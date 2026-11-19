import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Paginated, UsageRecordView, UsageSummary } from '@duewise/shared';
import { AuthIdentity } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import { UsageHistoryQueryDto, UsageQueryDto } from './usage.dto';
import { UsageService } from './usage.service';

@ApiTags('usage')
@ApiBearerAuth()
@Controller('usage')
export class UsageController {
  constructor(private readonly usage: UsageService) {}

  @Get()
  @ApiOkResponse({ description: 'Usage summary for a workspace plus global live-usage counters.' })
  summary(@CurrentUser() user: AuthIdentity, @Query() q: UsageQueryDto): Promise<UsageSummary> {
    return this.usage.summary(q.workspaceId, user.userId);
  }

  @Get('history')
  @ApiOkResponse({ description: 'Provider usage records for a workspace, newest first.' })
  history(
    @CurrentUser() user: AuthIdentity,
    @Query() q: UsageHistoryQueryDto,
  ): Promise<Paginated<UsageRecordView>> {
    return this.usage.history(q.workspaceId, user.userId, q.page, q.pageSize);
  }
}
