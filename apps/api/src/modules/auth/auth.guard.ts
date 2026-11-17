import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { UsersService } from '../users/users.service';
import { IS_PUBLIC } from './decorators';
import { SupabaseJwtVerifier, TokenVerificationError } from './supabase-jwt.verifier';
import { AuthenticatedRequest } from './auth.types';

/**
 * Global guard: every route requires a valid Supabase bearer token unless marked `@Public()`.
 * On success the user's application profile is created or refreshed.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly verifier: SupabaseJwtVerifier,
    private readonly users: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request & Partial<AuthenticatedRequest>>();
    const header = request.headers.authorization;
    const match = typeof header === 'string' ? /^Bearer\s+(\S+)$/i.exec(header) : null;
    if (!match?.[1]) throw new UnauthorizedException('Missing bearer token');

    try {
      const identity = await this.verifier.verify(match[1]);
      await this.users.syncFromIdentity(identity);
      request.user = identity;
      return true;
    } catch (err) {
      if (err instanceof TokenVerificationError) throw new UnauthorizedException(err.message);
      throw err;
    }
  }
}
