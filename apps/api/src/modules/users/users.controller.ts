import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { UserProfile } from '@duewise/shared';
import { CurrentUser } from '../auth/decorators';
import { AuthIdentity } from '../auth/auth.types';
import { UserProfileDto } from './users.dto';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  @ApiOkResponse({ type: UserProfileDto, description: 'The authenticated user profile.' })
  me(@CurrentUser() user: AuthIdentity): Promise<UserProfile> {
    return this.users.getProfile(user.userId);
  }
}
