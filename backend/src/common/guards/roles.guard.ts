import { Injectable, CanActivate, ExecutionContext, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

const HIERARCHY = ['viewer', 'analyst', 'trader', 'risk_approver', 'admin'];

/**
 * Hierarchical role-based authorization guard.
 * Roles are ordered: viewer < analyst < trader < risk_approver < admin.
 * `risk_approver` is the independent maker-checker identity for Master Risk Governance approvals:
 * it can approve/reject risk governance configurations and exception ceilings but does not receive
 * admin-only capabilities (user management, master policy editing, settings).
 * A user with a higher-level role can access endpoints requiring a lower role.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  /**
   * Checks whether the current user has sufficient role to access the endpoint.
   * @param context - The execution context containing the request and handler metadata
   * @returns true if the user's role meets or exceeds the required role level
   * @throws UnauthorizedException if no authenticated user is present
   * @throws ForbiddenException if the user's role is insufficient
   */
  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.get<string[]>('roles', context.getHandler());
    if (!roles || roles.length === 0) return true;

    const request = context.switchToHttp().getRequest();
    const user = request.user;
    if (!user) throw new UnauthorizedException('Authentication required');

    const userLevel = HIERARCHY.indexOf(user.role);
    if (userLevel === -1) throw new ForbiddenException(`Unknown role: ${user.role}`);

    const requiredLevels = roles.map((r) => HIERARCHY.indexOf(r));
    if (requiredLevels.some((l) => l === -1)) {
      throw new ForbiddenException('Invalid role requirement');
    }

    const requiredLevel = Math.min(...requiredLevels);
    if (userLevel < requiredLevel) {
      throw new ForbiddenException(`Insufficient role. Required: ${roles.join(' or ')}, have: ${user.role}`);
    }

    return true;
  }
}
