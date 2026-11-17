import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { AuthenticatedRequest, AuthIdentity } from './auth.types';

export const IS_PUBLIC = 'duewise:isPublic';

/** Marks a route as accessible without authentication. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Injects the verified identity of the current request. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthIdentity =>
    ctx.switchToHttp().getRequest<AuthenticatedRequest>().user,
);
