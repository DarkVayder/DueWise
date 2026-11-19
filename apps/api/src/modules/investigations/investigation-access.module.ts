import { Module } from '@nestjs/common';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { InvestigationAccessService } from './investigation-access.service';

@Module({
  imports: [WorkspacesModule],
  providers: [InvestigationAccessService],
  exports: [InvestigationAccessService],
})
export class InvestigationAccessModule {}
