import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  registerDecorator,
  ValidationOptions,
} from 'class-validator';
import {
  INVESTIGATION_CATEGORY_KEYS,
  INVESTIGATION_LIMITS,
  INVESTIGATION_MODES,
  INVESTIGATION_STATUSES,
  InvestigationMode,
  InvestigationStatus,
  isAssignedCountryCode,
  REQUESTED_PROVIDER_MODES,
  RequestedProviderMode,
  SOURCE_STATUSES,
  SourceStatus,
} from '@duewise/shared';
import { PaginationDto } from '../usage/usage.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;
/** Empty strings clear optional fields on PATCH. */
const emptyToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === ''
    ? null
    : typeof value === 'string'
      ? value.trim()
      : value;

function IsCountryCode(options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isCountryCode',
      target: object.constructor,
      propertyName,
      options: {
        message: 'region must be an ISO 3166-1 alpha-2 country code, e.g. NG',
        ...options,
      },
      validator: { validate: (v: unknown) => typeof v === 'string' && isAssignedCountryCode(v) },
    });
}

const LANGUAGE_RE = /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/;

export class CreateInvestigationDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  workspaceId: string;

  @ApiProperty({
    minLength: 3,
    maxLength: INVESTIGATION_LIMITS.titleMax,
    example: 'Should I join Northwind Analytics?',
  })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(INVESTIGATION_LIMITS.titleMax)
  title: string;

  @ApiPropertyOptional({ maxLength: INVESTIGATION_LIMITS.descriptionMax })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(INVESTIGATION_LIMITS.descriptionMax)
  description?: string;

  @ApiProperty({ enum: INVESTIGATION_CATEGORY_KEYS })
  @IsIn(INVESTIGATION_CATEGORY_KEYS)
  category: string;

  @ApiPropertyOptional({ enum: INVESTIGATION_MODES, default: 'INVESTIGATE' })
  @IsOptional()
  @IsIn(INVESTIGATION_MODES)
  mode?: InvestigationMode;

  @ApiProperty({
    minLength: INVESTIGATION_LIMITS.queryMin,
    maxLength: INVESTIGATION_LIMITS.queryMax,
    example: 'Northwind Analytics company reviews',
  })
  @Transform(trim)
  @IsString()
  @MinLength(INVESTIGATION_LIMITS.queryMin)
  @MaxLength(INVESTIGATION_LIMITS.queryMax)
  query: string;

  @ApiPropertyOptional({ description: 'Public http(s) URL related to the subject.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(INVESTIGATION_LIMITS.urlMax)
  subjectUrl?: string;

  @ApiPropertyOptional({
    example: 'NG',
    description: 'ISO 3166-1 alpha-2 country. Omit for global research.',
  })
  @IsOptional()
  @Transform(upper)
  @IsCountryCode()
  region?: string;

  @ApiPropertyOptional({ example: 'en', description: 'BCP 47 language preference.' })
  @IsOptional()
  @Transform(trim)
  @Matches(LANGUAGE_RE, { message: 'language must be a BCP 47 tag, e.g. en' })
  language?: string;
}

export class UpdateInvestigationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(INVESTIGATION_LIMITS.titleMax)
  title?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(INVESTIGATION_LIMITS.descriptionMax)
  description?: string | null;

  @ApiPropertyOptional({ enum: INVESTIGATION_CATEGORY_KEYS })
  @IsOptional()
  @IsIn(INVESTIGATION_CATEGORY_KEYS)
  category?: string;

  @ApiPropertyOptional({ enum: INVESTIGATION_MODES })
  @IsOptional()
  @IsIn(INVESTIGATION_MODES)
  mode?: InvestigationMode;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(INVESTIGATION_LIMITS.queryMin)
  @MaxLength(INVESTIGATION_LIMITS.queryMax)
  query?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(INVESTIGATION_LIMITS.urlMax)
  subjectUrl?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform((p) => (emptyToNull(p) === null ? null : upper(p)))
  @ValidateIf((_o, v) => v !== null)
  @IsCountryCode()
  region?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_o, v) => v !== null)
  @Matches(LANGUAGE_RE, { message: 'language must be a BCP 47 tag, e.g. en' })
  language?: string | null;
}

export class ListInvestigationsQueryDto extends PaginationDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  workspaceId: string;

  @ApiPropertyOptional({ enum: INVESTIGATION_STATUSES })
  @IsOptional()
  @IsIn(INVESTIGATION_STATUSES)
  status?: InvestigationStatus;

  @ApiPropertyOptional({ enum: INVESTIGATION_CATEGORY_KEYS })
  @IsOptional()
  @IsIn(INVESTIGATION_CATEGORY_KEYS)
  category?: string;

  @ApiPropertyOptional({ description: 'Case-insensitive search in title and query.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  q?: string;
}

export class RunInvestigationDto {
  @ApiPropertyOptional({
    enum: REQUESTED_PROVIDER_MODES,
    default: 'AUTO',
    description: 'AUTO uses live research when available, otherwise demo data when it exists.',
  })
  @IsOptional()
  @IsIn(REQUESTED_PROVIDER_MODES)
  providerMode?: RequestedProviderMode;
}

export class ListSourcesQueryDto {
  @ApiPropertyOptional({ enum: SOURCE_STATUSES })
  @IsOptional()
  @IsIn(SOURCE_STATUSES)
  status?: SourceStatus;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 50 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize: number = 50;
}
