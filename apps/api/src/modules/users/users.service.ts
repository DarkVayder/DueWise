import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, User } from '@prisma/client';
import {
  DEFAULT_PREFERENCES,
  UpdateProfileInput,
  UserPreferences,
  UserProfile,
} from '@duewise/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthIdentity } from '../auth/auth.types';
import { generateWorkspaceSlug } from '../workspaces/slug';

export function toUserProfile(u: User): UserProfile {
  return {
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    avatarUrl: u.avatarUrl,
    preferences: readPreferences(u.preferences),
    createdAt: u.createdAt.toISOString(),
    updatedAt: u.updatedAt.toISOString(),
  };
}

export function readPreferences(value: Prisma.JsonValue | null): UserPreferences {
  const raw = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<
    string,
    unknown
  >;
  const mode = raw.defaultProviderMode;
  return {
    defaultRegion: typeof raw.defaultRegion === 'string' ? raw.defaultRegion : null,
    defaultLanguage: typeof raw.defaultLanguage === 'string' ? raw.defaultLanguage : null,
    defaultProviderMode:
      mode === 'AUTO' || mode === 'LIVE' || mode === 'DEMO'
        ? mode
        : DEFAULT_PREFERENCES.defaultProviderMode,
  };
}

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Ensures an application profile exists for a verified identity.
   * New users receive a personal workspace in the same transaction.
   */
  async syncFromIdentity(identity: AuthIdentity): Promise<void> {
    const existing = await this.prisma.user.findUnique({ where: { id: identity.userId } });
    if (existing) {
      if (existing.email !== identity.email) {
        await this.prisma.user.update({
          where: { id: existing.id },
          data: { email: identity.email },
        });
      }
      return;
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.user.create({
          data: {
            id: identity.userId,
            email: identity.email,
            displayName: identity.displayName,
            avatarUrl: identity.avatarUrl,
          },
        });
        const name = 'Personal';
        const workspace = await tx.workspace.create({
          data: {
            name,
            slug: generateWorkspaceSlug(identity.displayName ?? 'personal'),
            type: 'PERSONAL',
            ownerId: identity.userId,
            members: { create: { userId: identity.userId, role: 'OWNER' } },
          },
        });
        await this.audit.record(
          {
            workspaceId: workspace.id,
            actorId: identity.userId,
            action: 'user.registered',
            entityType: 'User',
            entityId: identity.userId,
          },
          tx,
        );
      });
      this.logger.log(`Provisioned profile for user ${identity.userId}`);
    } catch (err) {
      // A concurrent request may have provisioned the same user first.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const nowExists = await this.prisma.user.findUnique({ where: { id: identity.userId } });
        if (nowExists) return;
      }
      throw err;
    }
  }

  async getProfile(userId: string): Promise<UserProfile> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    return toUserProfile(user);
  }

  async updateProfile(userId: string, input: UpdateProfileInput): Promise<UserProfile> {
    const current = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!current) throw new NotFoundException('User not found');
    const data: Prisma.UserUpdateInput = {};
    if (input.displayName !== undefined) data.displayName = input.displayName?.trim() || null;
    if (input.preferences) {
      // DTO class fields exist as own properties set to undefined; only apply provided values.
      const provided = Object.fromEntries(
        Object.entries(input.preferences).filter(([, v]) => v !== undefined),
      );
      const merged = { ...readPreferences(current.preferences), ...provided };
      data.preferences = merged as unknown as Prisma.InputJsonValue;
    }
    const user = await this.prisma.user.update({ where: { id: userId }, data });
    return toUserProfile(user);
  }
}
