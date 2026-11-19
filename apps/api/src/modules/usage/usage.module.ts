import { Module } from '@nestjs/common';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { UsageMeterService } from './usage-meter.service';
import { UsageController } from './usage.controller';
import { UsageService } from './usage.service';

@Module({
  imports: [WorkspacesModule],
  controllers: [UsageController],
  providers: [UsageMeterService, UsageService],
  exports: [UsageMeterService, UsageService],
})
export class UsageModule {}
