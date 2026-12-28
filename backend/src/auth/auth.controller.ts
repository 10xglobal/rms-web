import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { LoginResponse, RefreshResponse, User } from '../contract/types';
import type { Env } from '../config/env';
import type { AuthUser } from '../common/auth/auth-user';
import { AuthRateLimit, CurrentUser, Public } from '../common/auth/decorators';
import { ChangePasswordDto, ForgotPasswordDto, LoginDto, TokenPasswordDto } from './auth.dto';
import { AuthService } from './auth.service';
import { clearRefreshCookie, type CookiePolicy, readRefreshCookie, setRefreshCookie } from './refresh-cookie';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  private readonly cookie: CookiePolicy;

  constructor(
    private readonly auth: AuthService,
    config: ConfigService<Env, true>,
  ) {
    // Secure cookies need HTTPS. Local development runs on http://localhost.
    this.cookie = {
      secure: config.get('NODE_ENV', { infer: true }) === 'production',
      sameSite: config.get('REFRESH_COOKIE_SAMESITE', { infer: true }),
    };
  }

  @Public()
  @AuthRateLimit()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: LoginDto, @Res({ passthrough: true }) res: Response): Promise<LoginResponse> {
    const result = await this.auth.login(body.email, body.password, body.rememberMe);
    setRefreshCookie(res, result.refresh, this.cookie);
    return result.body;
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<RefreshResponse> {
    try {
      const result = await this.auth.refresh(readRefreshCookie(req));
      setRefreshCookie(res, result.refresh, this.cookie);
      return result.body;
    } catch (error) {
      clearRefreshCookie(res, this.cookie);
      throw error;
    }
  }

  @ApiBearerAuth()
  @Post('logout')
  @HttpCode(204)
  async logout(
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logout(user, readRefreshCookie(req));
    clearRefreshCookie(res, this.cookie);
  }

  @ApiBearerAuth()
  @Get('me')
  me(@CurrentUser() user: AuthUser): Promise<User> {
    return this.auth.me(user);
  }

  @Public()
  @AuthRateLimit()
  @Post('forgot-password')
  @HttpCode(204)
  async forgotPassword(@Body() body: ForgotPasswordDto): Promise<void> {
    await this.auth.forgotPassword(body.email);
  }

  @Public()
  @AuthRateLimit()
  @Post('reset-password')
  @HttpCode(204)
  async resetPassword(@Body() body: TokenPasswordDto): Promise<void> {
    await this.auth.resetPassword(body.token, body.password);
  }

  @Public()
  @AuthRateLimit()
  @Post('set-password')
  @HttpCode(204)
  async setPassword(@Body() body: TokenPasswordDto): Promise<void> {
    await this.auth.setPassword(body.token, body.password);
  }

  @ApiBearerAuth()
  @Post('change-password')
  @HttpCode(204)
  async changePassword(@CurrentUser() user: AuthUser, @Body() body: ChangePasswordDto): Promise<void> {
    await this.auth.changePassword(user, body.currentPassword, body.newPassword);
  }
}
