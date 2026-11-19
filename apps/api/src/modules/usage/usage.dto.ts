import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsUUID, Max, Min } from 'class-validator';

export class UsageQueryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  workspaceId: string;
}

export class PaginationDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize: number = 20;
}

export class UsageHistoryQueryDto extends PaginationDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  workspaceId: string;
}
