/**
 * Legacy compatibility re-export (P2-01). The canonical JSON/hash helpers now
 * live in `src/common/canonical-strategy/canonical-json.ts` so the contract is
 * shared one-way without cross-module folder coupling.
 */
export * from '../../common/canonical-strategy/canonical-json';
