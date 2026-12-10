import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IdType, TenantStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEmail, IsEnum, IsOptional, IsString, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import type {
  CreateTenantRequest,
  EmergencyContact,
  NotificationPreferences,
  TenantFilters,
  UpdateMyContactRequest,
  UpdateTenantRequest,
} from '../contract/types';
import { ListQueryDto } from '../common/pagination/pagination';
import { IsPhone, Trim } from '../common/validation/validators';

const lowerTrim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);
/** Empty strings mean "none" for optional text such as WhatsApp and address. */
const emptyToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? (value.trim() === '' ? null : value.trim()) : value;
/** ID numbers are stored without spaces and upper case, like the frontend sends them. */
const idNumber = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.replace(/\s/g, '').toUpperCase() : value);

export class EmergencyContactDto implements EmergencyContact {
  @ApiProperty() @Trim() @IsString() @MinLength(2, { message: 'Enter the contact name' }) name!: string;
  @ApiProperty() @Trim() @IsPhone() phone!: string;
  @ApiProperty() @Trim() @IsString() @MinLength(2, { message: 'Enter the relationship, for example Spouse' }) relationship!: string;
}

export class CreateTenantDto implements CreateTenantRequest {
  @ApiProperty() @Trim() @IsString() @MinLength(2, { message: 'Enter the full name' }) fullName!: string;
  @ApiProperty({ enum: IdType }) @IsEnum(IdType, { message: 'Choose NIC or passport' }) idType!: IdType;
  /** Format is checked against idType in the service (NIC or passport pattern). */
  @ApiProperty() @Transform(idNumber) @IsString() @MinLength(1, { message: 'Enter the ID number' }) idNumber!: string;
  @ApiProperty() @Trim() @IsPhone() phone!: string;
  @ApiProperty() @Transform(lowerTrim) @IsEmail({}, { message: 'Enter a valid email address' }) email!: string;

  @ApiProperty({ nullable: true, type: String })
  @Transform(emptyToNull)
  @ValidateIf((_o, value) => value !== null && value !== undefined)
  @IsPhone()
  whatsapp!: string | null;

  @ApiProperty({ nullable: true, type: String })
  @Transform(emptyToNull)
  @ValidateIf((_o, value) => value !== null && value !== undefined)
  @IsString()
  address!: string | null;

  @ApiProperty({ type: EmergencyContactDto }) @ValidateNested() @Type(() => EmergencyContactDto) emergencyContact!: EmergencyContactDto;
}

export class UpdateTenantDto implements UpdateTenantRequest {
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MinLength(2, { message: 'Enter the full name' }) fullName?: string;
  @ApiPropertyOptional({ enum: IdType }) @IsOptional() @IsEnum(IdType, { message: 'Choose NIC or passport' }) idType?: IdType;
  @ApiPropertyOptional() @IsOptional() @Transform(idNumber) @IsString() @MinLength(1, { message: 'Enter the ID number' }) idNumber?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsPhone() phone?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(lowerTrim) @IsEmail({}, { message: 'Enter a valid email address' }) email?: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_o, value) => value !== null)
  @IsPhone()
  whatsapp?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_o, value) => value !== null)
  @IsString()
  address?: string | null;

  @ApiPropertyOptional({ type: EmergencyContactDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => EmergencyContactDto)
  emergencyContact?: EmergencyContactDto;

  @ApiPropertyOptional({ enum: TenantStatus }) @IsOptional() @IsEnum(TenantStatus, { message: 'Choose a status' }) status?: TenantStatus;
}

export class TenantFiltersDto extends ListQueryDto implements TenantFilters {
  @ApiPropertyOptional({ enum: TenantStatus }) @IsOptional() @IsEnum(TenantStatus) status?: TenantStatus;
}

export class UpdateMyContactDto implements UpdateMyContactRequest {
  @ApiPropertyOptional() @IsOptional() @Trim() @IsPhone() phone?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(lowerTrim) @IsEmail({}, { message: 'Enter a valid email address' }) email?: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_o, value) => value !== null)
  @IsPhone()
  whatsapp?: string | null;
}

export class NotificationPreferencesDto implements NotificationPreferences {
  @ApiProperty() @IsBoolean() email!: boolean;
  @ApiProperty() @IsBoolean() sms!: boolean;
  @ApiProperty() @IsBoolean() whatsapp!: boolean;
}
