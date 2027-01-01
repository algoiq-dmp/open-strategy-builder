import { Module } from '@nestjs/common';
import { APP_GUARD, APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { buildThrottlerOptions } from './common/throttle-config';
import { MetricsModule } from './common/metrics.service';
import { PrismaModule } from './common/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { LlmModule } from './modules/llm/llm.module';
import { CompilerModule } from './modules/compiler/compiler.module';
import { StrategiesModule } from './modules/strategies/strategies.module';
import { UsersModule } from './modules/users/users.module';
import { RolesModule } from './modules/roles/roles.module';
import { AdjustmentsModule } from './modules/adjustments/adjustments.module';
import { TemplatesModule } from './modules/templates/templates.module';
import { ValidationModule } from './modules/validation/validation.module';
import { OutputsModule } from './modules/outputs/outputs.module';
import { VersionsModule } from './modules/versions/versions.module';
import { EnterpriseModule } from './modules/enterprise/enterprise.module';
import { ExternalSourceModule } from './modules/external-source';
import { AiStrategyModule } from './modules/ai-strategy';
import { EngineRegistryModule } from './modules/engine-registry';
import { MarketDataModule } from './modules/market-data';
import { RuleEvaluatorModule } from './modules/rule-evaluator';
import { StrategyTestingModule } from './modules/strategy-testing';
import { IntegrationSettingsModule } from './modules/integration-settings';
import { RiskGovernanceModule } from './modules/risk-governance';
import { ConnectivityModule } from './modules/connectivity';
import { IntegrationDocsModule } from './modules/integration-docs/integration-docs.module';
import { RouteAModule } from './modules/route-a/route-a.module';
import { RolesGuard } from './common/guards/roles.guard';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { CsrfGuard } from './common/guards/csrf.guard';
import { PermissionsGuard } from './common/guards/permissions.guard';
import { AllExceptionsFilter } from './common/filters/http-exception.filter';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter';
import { AuditModule } from './common/audit/audit.module';
import { AuditInterceptor } from './common/audit/audit.interceptor';
import { HealthController } from './common/health.controller';

/**
 * Strategy Factory backend (Stage 2 boundary):
 * strategy creation, configuration, validation, documentation and canonical
 * publication to Kuber Alpha. Trading operations, execution handoff, strategy
 * launch/exit, instances, alerts, watchlist and trade journal are owned by
 * Kuber Alpha and were retired from this application.
 */
@Module({
  imports: [
    ThrottlerModule.forRoot(buildThrottlerOptions()),
    MetricsModule,
    PrismaModule,
    AuditModule,
    AuthModule,
    LlmModule,
    CompilerModule,
    StrategiesModule,
    UsersModule,
    RolesModule,
    AdjustmentsModule,
    TemplatesModule,
    ValidationModule,
    OutputsModule,
    VersionsModule,
    EnterpriseModule,
    ExternalSourceModule,
    AiStrategyModule,
    EngineRegistryModule,
    MarketDataModule,
    RuleEvaluatorModule,
    StrategyTestingModule,
    IntegrationSettingsModule,
    RiskGovernanceModule,
    ConnectivityModule,
    IntegrationDocsModule,
    RouteAModule,
  ],
  controllers: [HealthController],
  providers: [
    // Order matters: authenticate first, then authorize.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
    { provide: APP_FILTER, useClass: PrismaExceptionFilter },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
