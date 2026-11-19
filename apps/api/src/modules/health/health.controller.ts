import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { HealthStatus, ProvidersHealth } from '@duewise/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { Public } from '../auth/decorators';
import { DemoDatasetService } from '../providers/demo/demo-datasets.service';
import { ProviderStateService } from '../providers/provider-state.service';

@ApiTags('system')
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly providerState: ProviderStateService,
    private readonly demo: DemoDatasetService,
  ) {}

  @Get()
  @Public()
  @ApiOkResponse({ description: 'API and database are reachable.' })
  @ApiServiceUnavailableResponse({ description: 'Database is unreachable.' })
  async check(@Res({ passthrough: true }) res: Response): Promise<HealthStatus> {
    let database: HealthStatus['database'] = 'up';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      database = 'down';
    }
    const status: HealthStatus['status'] = database === 'up' ? 'ok' : 'degraded';
    if (status !== 'ok') res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return { status, database, timestamp: new Date().toISOString() };
  }

  @Get('providers')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Research provider status',
    description:
      'Reports configuration, kill switch, automatic disablement and usage against limits. ' +
      'Does not call the provider, so checking health never consumes credits.',
  })
  async providers(): Promise<ProvidersHealth> {
    const live = await this.providerState.health();
    return {
      state: live.available ? 'LIVE' : 'DEMO',
      live,
      demo: { available: true, datasets: this.demo.list() },
    };
  }
}
