import { Module } from '@nestjs/common';
import { IntegrationDocsController } from './integration-docs.controller';
import { IntegrationDocsService } from './integration-docs.service';

@Module({
  controllers: [IntegrationDocsController],
  providers: [IntegrationDocsService],
  exports: [IntegrationDocsService],
})
export class IntegrationDocsModule {}
