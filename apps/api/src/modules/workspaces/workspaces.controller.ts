import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { WorkspaceMemberView, WorkspaceSummary } from '@duewise/shared';
import { AuthIdentity } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import {
  CreateWorkspaceDto,
  UpdateWorkspaceDto,
  WorkspaceMemberDto,
  WorkspaceSummaryDto,
} from './workspaces.dto';
import { WorkspacesService } from './workspaces.service';

const uuid = new ParseUUIDPipe();

@ApiTags('workspaces')
@ApiBearerAuth()
@Controller('workspaces')
export class WorkspacesController {
  constructor(private readonly workspaces: WorkspacesService) {}

  @Get()
  @ApiOkResponse({ type: [WorkspaceSummaryDto], description: 'Workspaces the user belongs to.' })
  list(@CurrentUser() user: AuthIdentity): Promise<WorkspaceSummary[]> {
    return this.workspaces.listForUser(user.userId);
  }

  @Post()
  @ApiCreatedResponse({ type: WorkspaceSummaryDto })
  create(
    @CurrentUser() user: AuthIdentity,
    @Body() dto: CreateWorkspaceDto,
  ): Promise<WorkspaceSummary> {
    return this.workspaces.create(user.userId, dto.name);
  }

  @Get(':id')
  @ApiOkResponse({ type: WorkspaceSummaryDto })
  @ApiNotFoundResponse({ description: 'Workspace does not exist or the user is not a member.' })
  get(@CurrentUser() user: AuthIdentity, @Param('id', uuid) id: string): Promise<WorkspaceSummary> {
    return this.workspaces.get(id, user.userId);
  }

  @Patch(':id')
  @ApiOkResponse({ type: WorkspaceSummaryDto })
  @ApiForbiddenResponse({ description: 'Requires OWNER or ADMIN role.' })
  @ApiNotFoundResponse({ description: 'Workspace does not exist or the user is not a member.' })
  update(
    @CurrentUser() user: AuthIdentity,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateWorkspaceDto,
  ): Promise<WorkspaceSummary> {
    return this.workspaces.rename(id, user.userId, dto.name);
  }

  @Get(':id/members')
  @ApiOkResponse({ type: [WorkspaceMemberDto] })
  @ApiNotFoundResponse({ description: 'Workspace does not exist or the user is not a member.' })
  members(
    @CurrentUser() user: AuthIdentity,
    @Param('id', uuid) id: string,
  ): Promise<WorkspaceMemberView[]> {
    return this.workspaces.listMembers(id, user.userId);
  }
}
