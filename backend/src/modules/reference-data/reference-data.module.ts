import { Module } from '@nestjs/common';
import { InstrumentMasterService } from './instrument-master.service';

/**
 * Shared reference-data services extracted from the retired execution module.
 *
 * `InstrumentMasterService` (Surya FO contract master lookup) is used by the
 * Lakshmi live connector (ATM option subscription) and the Strategy Factory
 * monitoring/readiness diagnostics. It is read-only reference data and places
 * no orders.
 */
@Module({
  providers: [InstrumentMasterService],
  exports: [InstrumentMasterService],
})
export class ReferenceDataModule {}
