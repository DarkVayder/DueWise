import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import {
  AnalysisView,
  FINDING_KINDS,
  FINDING_STATUSES,
  FindingKind,
  FindingStatus,
  FindingView,
} from '@duewise/shared';
import { AuthIdentity } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import { InvestigationAccessService } from '../investigations/investigation-access.service';
import { AnalysisService } from './analysis.service';

const uuid = new ParseUUIDPipe();

export class FindingsQueryDto {
  @ApiPropertyOptional({ enum: FINDING_STATUSES })
  @IsOptional()
  @IsIn(FINDING_STATUSES)
  status?: FindingStatus;

  @ApiPropertyOptional({ enum: FINDING_KINDS })
  @IsOptional()
  @IsIn(FINDING_KINDS)
  kind?: FindingKind;
}

@ApiTags('analysis')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Not found, or the caller is not a member of its workspace.' })
@Controller('investigations/:id')
export class AnalysisController {
  constructor(
    private readonly analysis: AnalysisService,
    private readonly access: InvestigationAccessService,
  ) {}

  @Get('findings')
  @ApiOperation({
    summary: 'Findings with their evidence',
    description:
      'Each finding lists the sources that support, contradict or mention it, with the quoted excerpt. ' +
      'Excerpts are untrusted third-party text. Confidence is an evidence-quality score, not a probability.',
  })
  @ApiOkResponse({
    description: 'Findings, claim first, then conflicts, warnings, facts and gaps.',
  })
  async findings(
    @CurrentUser() user: AuthIdentity,
    @Param('id', uuid) id: string,
    @Query() q: FindingsQueryDto,
  ): Promise<FindingView[]> {
    await this.access.load(id, user.userId);
    return this.analysis.findings(id, q);
  }

  @Get('analysis')
  @ApiOperation({
    summary: 'Evidence overview',
    description:
      'Counts by status and source type, coverage of expected attributes, attention points and limitations.',
  })
  async overview(
    @CurrentUser() user: AuthIdentity,
    @Param('id', uuid) id: string,
  ): Promise<AnalysisView> {
    await this.access.load(id, user.userId);
    return this.analysis.analysis(id);
  }
}
