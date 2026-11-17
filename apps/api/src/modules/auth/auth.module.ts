import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { UsersModule } from '../users/users.module';
import { AuthGuard } from './auth.guard';
import { SupabaseJwtVerifier } from './supabase-jwt.verifier';

@Module({
  imports: [UsersModule],
  providers: [SupabaseJwtVerifier, { provide: APP_GUARD, useClass: AuthGuard }],
  exports: [SupabaseJwtVerifier],
})
export class AuthModule {}
