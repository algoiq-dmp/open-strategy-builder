import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../common/prisma.service';
import { ACCESS_COOKIE } from '../../common/auth/auth-cookies';
import { getCachedJwtUser, invalidateJwtUserCache, setCachedJwtUser } from '../../common/auth/jwt-user-cache';

const fromCookie = (req: any): string | null => {
  if (!req) return null;
  return req.cookies?.[ACCESS_COOKIE] || null;
};

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    const secret = process.env.JWT_SECRET;
    if (!secret) throw new Error('JWT_SECRET environment variable is required');
    super({
      // Bearer remains supported for API clients; browsers use the HttpOnly cookie.
      jwtFromRequest: ExtractJwt.fromExtractors([ExtractJwt.fromAuthHeaderAsBearerToken(), fromCookie]),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: { sub: string; email: string; role: string; ver?: number }) {
    let user = getCachedJwtUser(payload.sub);
    if (!user) {
      const row = await this.prisma.user.findUnique({ where: { id: payload.sub } });
      if (!row || !row.isActive) {
        invalidateJwtUserCache(payload.sub);
        throw new UnauthorizedException();
      }
      user = {
        id: row.id,
        email: row.email,
        role: row.role,
        name: row.name,
        isActive: row.isActive,
        tokenVersion: row.tokenVersion ?? 0,
      };
      setCachedJwtUser(user);
    }
    if (!user || !user.isActive) {
      invalidateJwtUserCache(payload.sub);
      throw new UnauthorizedException();
    }
    if (payload.ver !== undefined && payload.ver !== user.tokenVersion) {
      invalidateJwtUserCache(payload.sub);
      throw new UnauthorizedException('Session has been revoked');
    }
    return { sub: user.id, email: user.email, role: user.role, name: user.name };
  }
}
