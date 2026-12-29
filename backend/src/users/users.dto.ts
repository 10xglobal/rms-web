import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Role, UserStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsArray, IsEmail, IsEnum, IsIn, IsOptional, IsString, IsUUID, MinLength, ValidateIf } from 'class-validator';
import type {
  CreateUserRequest,
  UpdateRolePermissionsRequest,
  UpdateUserRequest,
  UserFilters,
} from '../contract/types';
import { AUDIT_ACTIONS, type AuditAction, type AuditLogFilters } from '../contract/types';
import { ListQueryDto } from '../common/pagination/pagination';
import { IsIsoDate, IsPhone, Trim } from '../common/validation/validators';

const lowerTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;
const emptyToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? null : typeof value === 'string' ? value.trim() : value;

export class UserFiltersDto extends ListQueryDto implements UserFilters {
  @ApiPropertyOptional({ enum: Role })
  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @ApiPropertyOptional({ enum: UserStatus })
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;
}

export class CreateUserDto implements CreateUserRequest {
  @ApiProperty()
  @Trim()
  @IsString()
  @MinLength(2, { message: 'Name is too short' })
  name!: string;

  @ApiProperty()
  @Transform(lowerTrim)
  @IsEmail({}, { message: 'Enter a valid email address' })
  email!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_o, value) => value !== null)
  @IsPhone()
  phone?: string | null;

  @ApiProperty({ enum: Role })
  @IsEnum(Role, { message: 'Pick a role' })
  role!: Role;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_o, value) => value !== null)
  @IsUUID('all', { message: 'Pick a tenant' })
  tenantId?: string | null;
}

export class UpdateUserDto implements UpdateUserRequest {
  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MinLength(2, { message: 'Name is too short' })
  name?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_o, value) => value !== null)
  @IsPhone()
  phone?: string | null;

  @ApiPropertyOptional({ enum: Role })
  @IsOptional()
  @IsEnum(Role, { message: 'Pick a role' })
  role?: Role;

  @ApiPropertyOptional({ enum: UserStatus })
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;
}

export class UpdateRolePermissionsDto implements UpdateRolePermissionsRequest {
  @ApiProperty({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  permissions!: string[];
}

export class AuditLogFiltersDto extends ListQueryDto implements AuditLogFilters {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('all')
  userId?: string;

  @ApiPropertyOptional({ enum: AUDIT_ACTIONS })
  @IsOptional()
  @IsIn(AUDIT_ACTIONS as readonly string[])
  action?: AuditAction;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  entity?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsIsoDate()
  from?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsIsoDate()
  to?: string;
}
