import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsOptional, IsString, MinLength } from 'class-validator';
import type {
  ChangePasswordRequest,
  ForgotPasswordRequest,
  LoginRequest,
  ResetPasswordRequest,
  SetPasswordRequest,
} from '../contract/types';

const lowerTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export const PASSWORD_MESSAGE = 'Use at least 8 characters';

export class LoginDto implements LoginRequest {
  @ApiProperty({ example: 'admin@rms.lk' })
  @Transform(lowerTrim)
  @IsEmail({}, { message: 'Enter a valid email address' })
  email!: string;

  @ApiProperty({ example: 'your-password' })
  @IsString({ message: 'Password is required' })
  @MinLength(1, { message: 'Password is required' })
  password!: string;

  @ApiProperty({ required: false, default: false })
  @IsOptional()
  @IsBoolean()
  rememberMe: boolean = false;
}

export class ForgotPasswordDto implements ForgotPasswordRequest {
  @ApiProperty()
  @Transform(lowerTrim)
  @IsEmail({}, { message: 'Enter a valid email address' })
  email!: string;
}

export class TokenPasswordDto implements ResetPasswordRequest, SetPasswordRequest {
  @ApiProperty()
  @IsString()
  @MinLength(1, { message: 'The link is missing its token' })
  token!: string;

  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8, { message: PASSWORD_MESSAGE })
  password!: string;
}

export class ChangePasswordDto implements ChangePasswordRequest {
  @ApiProperty()
  @IsString()
  @MinLength(1, { message: 'Enter your current password' })
  currentPassword!: string;

  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8, { message: PASSWORD_MESSAGE })
  newPassword!: string;
}
