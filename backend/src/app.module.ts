import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PrismaModule } from './common/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { LlmModule } from './modules/llm/llm.module';
import { StrategiesModule } from './modules/strategies/strategies.module';
import { AdjustmentsModule } from './modules/adjustments/adjustments.module';
import { TemplatesModule } from './modules/templates/templates.module';
import { ValidationModule } from './modules/validation/validation.module';
import { OutputsModule } from './modules/outputs/outputs.module';
import { VersionsModule } from './modules/versions/versions.module';
import { RolesGuard } from './common/guards/roles.guard';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    LlmModule,
    StrategiesModule,
    AdjustmentsModule,
    TemplatesModule,
    ValidationModule,
    OutputsModule,
    VersionsModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
