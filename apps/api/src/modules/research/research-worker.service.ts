import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ResearchJob } from '@prisma/client';
import { APP_ENV, AppEnv } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { JobQueueService } from './job-queue.service';
import { ResearchPipelineService } from './research-pipeline.service';
import { ResearchError } from './research.errors';

/**
 * In-process background worker. Polls the job table, runs research with bounded concurrency
 * and persists progress so clients can follow it across page refreshes.
 */
@Injectable()
export class ResearchWorkerService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(ResearchWorkerService.name);
  readonly workerId = `${hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;
  private timer: NodeJS.Timeout | null = null;
  private readonly inFlight = new Set<Promise<void>>();
  private stopping = false;
  private ticking = false;
  private lastRecovery = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: JobQueueService,
    private readonly pipeline: ResearchPipelineService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.env.RESEARCH_WORKER_ENABLED) return;
    this.logger.log(`Research worker ${this.workerId} started`);
    this.timer = setInterval(() => void this.tick(), this.env.RESEARCH_WORKER_POLL_MS);
    this.timer.unref();
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopping = true;
    if (this.timer) clearInterval(this.timer);
    await Promise.allSettled([...this.inFlight]);
  }

  /** Claims jobs until concurrency is full or the queue is empty. */
  async tick(): Promise<void> {
    if (this.ticking || this.stopping) return;
    this.ticking = true;
    try {
      if (Date.now() - this.lastRecovery > 60_000) {
        this.lastRecovery = Date.now();
        await this.queue.recoverStale();
      }
      while (!this.stopping && this.inFlight.size < this.env.RESEARCH_WORKER_CONCURRENCY) {
        const job = await this.queue.claim(this.workerId);
        if (!job) break;
        const run = this.process(job).finally(() => this.inFlight.delete(run));
        this.inFlight.add(run);
      }
    } catch (err) {
      this.logger.error(`Worker tick failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      this.ticking = false;
    }
  }

  /** Processes runnable jobs sequentially until none remain. Used by tests and scripts. */
  async drain(): Promise<number> {
    let processed = 0;
    for (;;) {
      const job = await this.queue.claim(this.workerId);
      if (!job) return processed;
      await this.process(job);
      processed++;
    }
  }

  private async process(job: ResearchJob): Promise<void> {
    const investigation = await this.prisma.investigation.findUnique({
      where: { id: job.investigationId },
    });
    if (!investigation) return; // deleted while queued; cascade removes the job

    try {
      await this.pipeline.run(job, investigation, async (progress, stage) => {
        await this.queue.progress(job, this.workerId, progress, stage);
      });
      await this.queue.succeed(job, this.workerId);
    } catch (err) {
      const error = ResearchError.from(err);
      if (!(err instanceof ResearchError)) {
        this.logger.warn(
          `Job ${job.id} failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      await this.queue.fail(job, this.workerId, error.message, error.retryable);
    }
  }
}
