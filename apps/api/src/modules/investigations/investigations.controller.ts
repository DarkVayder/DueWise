import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import {
  InvestigationStatusView,
  InvestigationView,
  Paginated,
  SourceDetailView,
  SourceView,
} from '@duewise/shared';
import { AuthIdentity } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import {
  CreateInvestigationDto,
  ListInvestigationsQueryDto,
  ListSourcesQueryDto,
  RunInvestigationDto,
  UpdateInvestigationDto,
} from './investigations.dto';
import { InvestigationsService } from './investigations.service';

const uuid = new ParseUUIDPipe();

@ApiTags('investigations')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Not found, or the caller is not a member of its workspace.' })
@Controller('investigations')
export class InvestigationsController {
  constructor(private readonly investigations: InvestigationsService) {}

  @Get()
  @ApiOperation({ summary: 'List investigations in a workspace' })
  @ApiOkResponse({ description: 'Paginated investigations, newest first.' })
  list(
    @CurrentUser() user: AuthIdentity,
    @Query() q: ListInvestigationsQueryDto,
  ): Promise<Paginated<InvestigationView>> {
    return this.investigations.list(user.userId, q);
  }

  @Post()
  @ApiOperation({ summary: 'Create an investigation (MEMBER or higher)' })
  @ApiCreatedResponse({ description: 'The created investigation, in DRAFT status.' })
  @ApiTooManyRequestsResponse({ description: 'Per-user creation limit reached.' })
  create(
    @CurrentUser() user: AuthIdentity,
    @Body() dto: CreateInvestigationDto,
  ): Promise<InvestigationView> {
    return this.investigations.create(user.userId, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get an investigation' })
  get(
    @CurrentUser() user: AuthIdentity,
    @Param('id', uuid) id: string,
  ): Promise<InvestigationView> {
    return this.investigations.get(id, user.userId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit an investigation that is not running (MEMBER or higher)' })
  @ApiConflictResponse({ description: 'Research is queued or running.' })
  update(
    @CurrentUser() user: AuthIdentity,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateInvestigationDto,
  ): Promise<InvestigationView> {
    return this.investigations.update(id, user.userId, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an investigation (creator, ADMIN or OWNER)' })
  @ApiNoContentResponse()
  async remove(@CurrentUser() user: AuthIdentity, @Param('id', uuid) id: string): Promise<void> {
    await this.investigations.remove(id, user.userId);
  }

  @Post(':id/run')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Start research',
    description:
      'Queues a research job. The job runs in the background; poll GET /investigations/{id}/status. ' +
      'providerMode AUTO uses live research when available and falls back to demo data.',
  })
  @ApiAcceptedResponse({ description: 'Research queued. Returns the current status.' })
  @ApiConflictResponse({
    description: 'Research already running, or no provider can serve this run.',
  })
  @ApiTooManyRequestsResponse({ description: 'Per-user run limit reached.' })
  run(
    @CurrentUser() user: AuthIdentity,
    @Param('id', uuid) id: string,
    @Body() dto: RunInvestigationDto,
  ): Promise<InvestigationStatusView> {
    return this.investigations.run(id, user.userId, dto.providerMode ?? 'AUTO');
  }

  @Get(':id/status')
  @ApiOperation({ summary: 'Research progress (persisted; safe to poll after a page refresh)' })
  status(
    @CurrentUser() user: AuthIdentity,
    @Param('id', uuid) id: string,
  ): Promise<InvestigationStatusView> {
    return this.investigations.status(id, user.userId);
  }

  @Get(':id/sources')
  @ApiOperation({ summary: 'Sources collected for the investigation (without page content)' })
  sources(
    @CurrentUser() user: AuthIdentity,
    @Param('id', uuid) id: string,
    @Query() q: ListSourcesQueryDto,
  ): Promise<Paginated<SourceView>> {
    return this.investigations.sources(id, user.userId, q);
  }

  @Get(':id/sources/:sourceId')
  @ApiOperation({
    summary: 'One source including its retrieved Markdown',
    description:
      'contentMarkdown is untrusted third-party content and must be sanitised before rendering.',
  })
  source(
    @CurrentUser() user: AuthIdentity,
    @Param('id', uuid) id: string,
    @Param('sourceId', uuid) sourceId: string,
  ): Promise<SourceDetailView> {
    return this.investigations.source(id, sourceId, user.userId);
  }
}
