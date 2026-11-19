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
} from '@nestjs/common';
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
  AddMemberDto,
  CreateWorkspaceDto,
  UpdateMemberDto,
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

  @Post(':id/members')
  @ApiCreatedResponse({
    type: WorkspaceMemberDto,
    description: 'ADMIN or OWNER. The person must already have an account.',
  })
  @ApiForbiddenResponse({ description: 'Requires OWNER or ADMIN role.' })
  addMember(
    @CurrentUser() user: AuthIdentity,
    @Param('id', uuid) id: string,
    @Body() dto: AddMemberDto,
  ): Promise<WorkspaceMemberView> {
    return this.workspaces.addMember(id, user.userId, dto.email, dto.role);
  }

  @Patch(':id/members/:memberId')
  @ApiOkResponse({
    type: WorkspaceMemberDto,
    description: 'ADMIN or OWNER. The owner role cannot change.',
  })
  updateMember(
    @CurrentUser() user: AuthIdentity,
    @Param('id', uuid) id: string,
    @Param('memberId', uuid) memberId: string,
    @Body() dto: UpdateMemberDto,
  ): Promise<WorkspaceMemberView> {
    return this.workspaces.updateMemberRole(id, user.userId, memberId, dto.role);
  }

  @Delete(':id/members/:memberId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOkResponse({ description: 'Admins remove members; anyone except the owner can leave.' })
  async removeMember(
    @CurrentUser() user: AuthIdentity,
    @Param('id', uuid) id: string,
    @Param('memberId', uuid) memberId: string,
  ): Promise<void> {
    await this.workspaces.removeMember(id, user.userId, memberId);
  }
}
