import { Inject, Injectable, Logger } from '@nestjs/common';
import { ResearchJob } from '@prisma/client';
import { APP_ENV, AppEnv } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * PostgreSQL-backed job queue. No Redis or external queue is needed.
 *
 * Claiming uses `FOR UPDATE SKIP LOCKED` inside a single UPDATE statement, so any number of
 * API instances can poll the same table without processing a job twice. Every state change
 * after the claim is conditional on the worker still owning the lock.
 */
@Injectable()
export class JobQueueService {
  private readonly logger = new Logger(JobQueueService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  /** Atomically claims the next runnable job, or returns null. */
  async claim(workerId: string): Promise<ResearchJob | null> {
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
      UPDATE "ResearchJob"
      SET "status" = 'RUNNING',
          "lockedAt" = NOW(),
          "lockedBy" = ${workerId},
          "attempts" = "attempts" + 1,
          "startedAt" = COALESCE("startedAt", NOW()),
          "stage" = 'starting'
      WHERE "id" = (
        SELECT "id" FROM "ResearchJob"
        WHERE "status" = 'QUEUED' AND "runAfter" <= NOW()
        ORDER BY "runAfter" ASC, "createdAt" ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      )
      RETURNING "id"`;
    const id = rows[0]?.id;
    if (!id) return null;

    const job = await this.prisma.researchJob.findUniqueOrThrow({ where: { id } });
    await this.prisma.investigation.update({
      where: { id: job.investigationId },
      data: { status: 'RUNNING' },
    });
    return job;
  }

  /** Records progress and refreshes the lock (heartbeat). False if the lock was lost. */
  async progress(
    job: ResearchJob,
    workerId: string,
    progress: number,
    stage: string,
  ): Promise<boolean> {
    const { count } = await this.prisma.researchJob.updateMany({
      where: { id: job.id, lockedBy: workerId, status: 'RUNNING' },
      data: { progress: Math.max(0, Math.min(100, progress)), stage, lockedAt: new Date() },
    });
    return count === 1;
  }

  async succeed(job: ResearchJob, workerId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.researchJob.updateMany({
        where: { id: job.id, lockedBy: workerId, status: 'RUNNING' },
        data: {
          status: 'SUCCEEDED',
          progress: 100,
          stage: 'completed',
          errorMessage: null,
          completedAt: new Date(),
          lockedAt: null,
          lockedBy: null,
        },
      });
      if (count === 1) {
        await tx.investigation.update({
          where: { id: job.investigationId },
          data: { status: 'COMPLETED', completedAt: new Date() },
        });
      }
    });
  }

  /** Re-queues with exponential backoff when retryable and attempts remain; otherwise fails. */
  async fail(
    job: ResearchJob,
    workerId: string,
    message: string,
    retryable: boolean,
  ): Promise<void> {
    const current = await this.prisma.researchJob.findUnique({ where: { id: job.id } });
    if (!current || current.lockedBy !== workerId || current.status !== 'RUNNING') return;

    const retry = retryable && current.attempts < current.maxAttempts;
    const delayMs = Math.min(10 * 60_000, 15_000 * 2 ** (current.attempts - 1));
    await this.prisma.$transaction(async (tx) => {
      await tx.researchJob.update({
        where: { id: job.id },
        data: retry
          ? {
              status: 'QUEUED',
              stage: 'waiting to retry',
              errorMessage: message,
              runAfter: new Date(Date.now() + delayMs),
              lockedAt: null,
              lockedBy: null,
            }
          : {
              status: 'FAILED',
              stage: 'failed',
              errorMessage: message,
              completedAt: new Date(),
              lockedAt: null,
              lockedBy: null,
            },
      });
      await tx.investigation.update({
        where: { id: job.investigationId },
        data: { status: retry ? 'QUEUED' : 'FAILED' },
      });
    });
  }

  /**
   * Recovers jobs whose worker stopped heart-beating (crash, deploy, sleep). They are re-queued
   * if attempts remain, otherwise marked failed. Returns the number of recovered jobs.
   */
  async recoverStale(): Promise<number> {
    const cutoff = new Date(Date.now() - this.env.RESEARCH_JOB_STALE_MS);
    const stale = await this.prisma.researchJob.findMany({
      where: { status: 'RUNNING', lockedAt: { lt: cutoff } },
    });
    for (const job of stale) {
      const retry = job.attempts < job.maxAttempts;
      await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.researchJob.updateMany({
          where: { id: job.id, status: 'RUNNING', lockedAt: job.lockedAt },
          data: retry
            ? {
                status: 'QUEUED',
                stage: 'recovered',
                lockedAt: null,
                lockedBy: null,
                runAfter: new Date(),
              }
            : {
                status: 'FAILED',
                stage: 'failed',
                errorMessage: 'Research stopped unexpectedly. Please run it again.',
                completedAt: new Date(),
                lockedAt: null,
                lockedBy: null,
              },
        });
        if (count === 1) {
          await tx.investigation.update({
            where: { id: job.investigationId },
            data: { status: retry ? 'QUEUED' : 'FAILED' },
          });
        }
      });
      this.logger.warn(`Recovered stale job ${job.id} (${retry ? 're-queued' : 'failed'})`);
    }
    return stale.length;
  }
}
