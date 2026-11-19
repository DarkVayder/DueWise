import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { ComparisonView, EXTRACTION_FIELDS } from '@duewise/shared';
import { AuthIdentity } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import { WorkspaceAccessService } from '../workspaces/workspace-access.service';
import { ComparisonService } from './comparison.service';

const uuid = new ParseUUIDPipe();

export class CreateComparisonDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiProperty({
    type: [String],
    format: 'uuid',
    description: 'Other completed investigations in the same workspace (1-4).',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  @IsUUID('all', { each: true })
  optionIds: string[];

  @ApiPropertyOptional({
    type: [String],
    enum: EXTRACTION_FIELDS.map((f) => f.key),
    description: 'Criteria to compare. Defaults to attributes found for at least two options.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(15)
  @IsString({ each: true })
  criteria?: string[];
}

export class ListComparisonsQueryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  workspaceId: string;
}

@ApiTags('comparisons')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Not found, or the caller is not a member of its workspace.' })
@Controller()
export class ComparisonsController {
  constructor(
    private readonly comparisons: ComparisonService,
    private readonly workspaces: WorkspaceAccessService,
  ) {}

  @Get('comparisons')
  @ApiOperation({ summary: 'Saved comparisons in a workspace, newest first' })
  async listForWorkspace(
    @CurrentUser() user: AuthIdentity,
    @Query() q: ListComparisonsQueryDto,
  ): Promise<ComparisonView[]> {
    await this.workspaces.requireMembership(q.workspaceId, user.userId);
    return this.comparisons.listForWorkspace(q.workspaceId);
  }

  @Post('investigations/:id/compare')
  @ApiOperation({
    summary: 'Compare this investigation with others against shared criteria (MEMBER or higher)',
  })
  @ApiCreatedResponse({
    description: 'Side-by-side values with evidence references and trade-offs.',
  })
  @ApiConflictResponse({
    description: 'An option has not completed research, or nothing is comparable.',
  })
  create(
    @CurrentUser() user: AuthIdentity,
    @Param('id', uuid) id: string,
    @Body() dto: CreateComparisonDto,
  ): Promise<ComparisonView> {
    return this.comparisons.create(id, user.userId, dto);
  }

  @Get('investigations/:id/comparisons')
  @ApiOperation({ summary: 'Comparisons created from this investigation, newest first' })
  list(
    @CurrentUser() user: AuthIdentity,
    @Param('id', uuid) id: string,
  ): Promise<ComparisonView[]> {
    return this.comparisons.listForInvestigation(id, user.userId);
  }

  @Get('comparisons/:id')
  @ApiOperation({ summary: 'A saved comparison' })
  get(@CurrentUser() user: AuthIdentity, @Param('id', uuid) id: string): Promise<ComparisonView> {
    return this.comparisons.get(id, user.userId);
  }
}
