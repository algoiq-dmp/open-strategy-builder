import 'reflect-metadata';
import { describe, it, expect } from 'vitest';
import { APP_GUARD } from '@nestjs/core';
import { AppModule } from '../app.module';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';

describe('Global guard order', () => {
  it('authenticates (JwtAuthGuard) before authorizing (RolesGuard)', () => {
    const providers: any[] = Reflect.getMetadata('providers', AppModule) || [];
    const guardClasses = providers.filter((p) => p && p.provide === APP_GUARD).map((p) => p.useClass);
    const jwtIndex = guardClasses.indexOf(JwtAuthGuard);
    const rolesIndex = guardClasses.indexOf(RolesGuard);

    expect(jwtIndex).toBeGreaterThanOrEqual(0);
    expect(rolesIndex).toBeGreaterThanOrEqual(0);
    expect(jwtIndex).toBeLessThan(rolesIndex);
  });
});
