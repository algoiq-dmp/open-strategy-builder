import { Controller, Post, Get, Body, UseGuards, Req, Res, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Throttle } from '@nestjs/throttler';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import type { Response } from 'express';
import { AuthService } from './auth.service';
import { LoginDto, RegisterDto, RefreshDto } from './dto/auth.dto';
import { Public } from '../../common/decorators/public.decorator';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  clearAuthCookies,
  isSecureRequest,
  setAuthCookies,
} from '../../common/auth/auth-cookies';

// Login/registration rate limits default to the production 5/min per IP. CI and
// local full-stack suites can raise them explicitly via environment variables;
// production keeps the strict default when unset.
const positiveInt = (value: string | undefined, fallback: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : fallback;
};
const LOGIN_THROTTLE = {
  default: {
    limit: positiveInt(process.env.AUTH_LOGIN_THROTTLE_LIMIT, 5),
    ttl: positiveInt(process.env.AUTH_LOGIN_THROTTLE_TTL_MS, 60000),
  },
};
const REGISTER_THROTTLE = {
  default: {
    limit: positiveInt(process.env.AUTH_REGISTER_THROTTLE_LIMIT, 5),
    ttl: positiveInt(process.env.AUTH_REGISTER_THROTTLE_TTL_MS, 60000),
  },
};

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  @Throttle(REGISTER_THROTTLE)
  @ApiOperation({ summary: 'Register a new user account' })
  async register(
    @Body() dto: RegisterDto,
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.register(dto.email, dto.name, dto.password, dto.role, dto.desk);
    setAuthCookies(res, result.token, result.refreshToken, result.expiresAt, isSecureRequest(req));
    return result;
  }

  @Public()
  @Post('login')
  @Throttle(LOGIN_THROTTLE)
  @ApiOperation({ summary: 'Login with username or email and password' })
  async login(@Body() dto: LoginDto, @Req() req: any, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.login(dto.loginId, dto.password);
    setAuthCookies(res, result.token, result.refreshToken, result.expiresAt, isSecureRequest(req));
    return result;
  }

  @Public()
  @Post('refresh')
  @ApiOperation({ summary: 'Refresh an expired access token' })
  async refresh(
    @Body() dto: RefreshDto,
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    const raw = dto?.refreshToken || req.cookies?.[REFRESH_COOKIE];
    if (!raw) throw new UnauthorizedException('Refresh token required');
    const result = await this.authService.refresh(raw);
    setAuthCookies(res, result.token, result.refreshToken, result.expiresAt, isSecureRequest(req));
    return result;
  }

  @Public()
  @Post('logout')
  @ApiOperation({ summary: 'Logout and invalidate refresh token' })
  async logout(
    @Body() dto: RefreshDto,
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    const raw = dto?.refreshToken || req.cookies?.[REFRESH_COOKIE];
    const accessCookie = req.cookies?.[ACCESS_COOKIE];
    const bearer = String(req.headers?.authorization || '').replace(/^Bearer\s+/i, '');
    await this.authService.logout(raw, accessCookie || bearer || undefined);
    clearAuthCookies(res, isSecureRequest(req));
    return { success: true };
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('profile')
  @ApiOperation({ summary: 'Get current user profile' })
  getProfile(@Req() req: any) {
    return this.authService.getProfile(req.user.sub);
  }
}
