export { compileStrategy, validatePackage } from "./compiler";
// NOTE: `compileFromDirectory` (fs-backed) lives in ./compiler-node and is
// deliberately NOT re-exported here — this barrel is imported by client code.
export type {
  CompilationResult,
  ExecutionObject,
  ExecutionMetadata,
  ExecutionConfig,
  ExecutionRules,
  RiskExecutionRules,
  ExecutionDNA,
  ExecutionValidation,
  CompilerError,
  ErrorCode,
  ErrorSeverity,
  CompilationMetadata,
  PackageValidationResult,
  LegCountDetail,
} from "./types";
export type {
  ParsedStrategyMD,
  ParsedMDLeg,
  ParsedStrategyJSON,
  ParsedDNAJSON,
} from "./types";
