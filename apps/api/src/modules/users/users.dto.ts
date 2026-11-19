import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  registerDecorator,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  isAssignedCountryCode,
  REQUESTED_PROVIDER_MODES,
  RequestedProviderMode,
  UpdateProfileInput,
  UserPreferences,
  UserProfile,
} from '@duewise/shared';

export class UserPreferencesDto implements UserPreferences {
  @ApiProperty({ type: String, nullable: true, example: 'NG' }) defaultRegion: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'en' }) defaultLanguage: string | null;
  @ApiProperty({ enum: REQUESTED_PROVIDER_MODES }) defaultProviderMode: RequestedProviderMode;
}

export class UserProfileDto implements UserProfile {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() email: string;
  @ApiProperty({ type: String, nullable: true }) displayName: string | null;
  @ApiProperty({ type: String, nullable: true }) avatarUrl: string | null;
  @ApiProperty({ type: UserPreferencesDto }) preferences: UserPreferences;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
}

const emptyToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? (value.trim() === '' ? null : value.trim()) : value;

function IsCountryCodeOrNull() {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isCountryCodeOrNull',
      target: object.constructor,
      propertyName,
      options: { message: 'defaultRegion must be an ISO 3166-1 alpha-2 country code' },
      validator: {
        validate: (v: unknown) => v === null || (typeof v === 'string' && isAssignedCountryCode(v)),
      },
    });
}

export class UpdatePreferencesDto implements Partial<UserPreferences> {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform((p) => {
    const v = emptyToNull(p);
    return typeof v === 'string' ? v.toUpperCase() : v;
  })
  @IsCountryCodeOrNull()
  defaultRegion?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_o, v) => v !== null)
  @Matches(/^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/, {
    message: 'defaultLanguage must be a BCP 47 tag',
  })
  defaultLanguage?: string | null;

  @ApiPropertyOptional({ enum: REQUESTED_PROVIDER_MODES })
  @IsOptional()
  @IsIn(REQUESTED_PROVIDER_MODES)
  defaultProviderMode?: RequestedProviderMode;
}

export class UpdateProfileDto implements UpdateProfileInput {
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 120 })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(120)
  displayName?: string | null;

  @ApiPropertyOptional({ type: UpdatePreferencesDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpdatePreferencesDto)
  preferences?: UpdatePreferencesDto;
}
