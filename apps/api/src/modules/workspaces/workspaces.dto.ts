import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import {
  AddMemberInput,
  ASSIGNABLE_ROLES,
  AssignableRole,
  CreateWorkspaceInput,
  UpdateWorkspaceInput,
  WORKSPACE_NAME_MAX,
  WORKSPACE_NAME_MIN,
  WORKSPACE_ROLES,
  WORKSPACE_TYPES,
  WorkspaceMemberView,
  WorkspaceRole,
  WorkspaceSummary,
  WorkspaceType,
} from '@duewise/shared';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateWorkspaceDto implements CreateWorkspaceInput {
  @ApiProperty({
    minLength: WORKSPACE_NAME_MIN,
    maxLength: WORKSPACE_NAME_MAX,
    example: 'Acme due diligence',
  })
  @Transform(trim)
  @IsString()
  @MinLength(WORKSPACE_NAME_MIN)
  @MaxLength(WORKSPACE_NAME_MAX)
  name: string;
}

export class UpdateWorkspaceDto implements UpdateWorkspaceInput {
  @ApiProperty({ minLength: WORKSPACE_NAME_MIN, maxLength: WORKSPACE_NAME_MAX })
  @Transform(trim)
  @IsString()
  @MinLength(WORKSPACE_NAME_MIN)
  @MaxLength(WORKSPACE_NAME_MAX)
  name: string;
}

export class WorkspaceSummaryDto implements WorkspaceSummary {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() slug: string;
  @ApiProperty({ enum: WORKSPACE_TYPES }) type: WorkspaceType;
  @ApiProperty({ format: 'uuid' }) ownerId: string;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ enum: WORKSPACE_ROLES, description: 'Role of the requesting user' })
  role: WorkspaceRole;
}

export class WorkspaceMemberDto implements WorkspaceMemberView {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) userId: string;
  @ApiProperty() email: string;
  @ApiProperty({ type: String, nullable: true }) displayName: string | null;
  @ApiProperty({ type: String, nullable: true }) avatarUrl: string | null;
  @ApiProperty({ enum: WORKSPACE_ROLES }) role: WorkspaceRole;
  @ApiProperty({ format: 'date-time' }) joinedAt: string;
}

export class AddMemberDto implements AddMemberInput {
  @ApiProperty({ example: 'colleague@example.com' })
  @Transform(trim)
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({ enum: ASSIGNABLE_ROLES })
  @IsIn(ASSIGNABLE_ROLES)
  role: AssignableRole;
}

export class UpdateMemberDto {
  @ApiProperty({ enum: ASSIGNABLE_ROLES })
  @IsIn(ASSIGNABLE_ROLES)
  role: AssignableRole;
}
