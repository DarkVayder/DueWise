import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppConfigModule } from './config/config.module';
import { AnalysisModule } from './modules/analysis/analysis.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { ComparisonsModule } from './modules/comparisons/comparisons.module';
import { HealthModule } from './modules/health/health.module';
import { InvestigationsModule } from './modules/investigations/investigations.module';
import { ProvidersModule } from './modules/providers/providers.module';
import { ReportsModule } from './modules/reports/reports.module';
import { ResearchModule } from './modules/research/research.module';
import { UsageModule } from './modules/usage/usage.module';
import { UsersModule } from './modules/users/users.module';
import { WorkspacesModule } from './modules/workspaces/workspaces.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [
    AppConfigModule,
    PrismaModule,
    // Baseline per-IP limit. Investigation creation and runs also have per-user limits
    // enforced from the database (see InvestigationsService).
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 120 }]),
    AuditModule,
    AuthModule,
    UsersModule,
    WorkspacesModule,
    UsageModule,
    ProvidersModule,
    ResearchModule,
    InvestigationsModule,
    AnalysisModule,
    ReportsModule,
    ComparisonsModule,
    HealthModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
