import {
  CallHandler,
  ExecutionContext,
  Global,
  HttpException,
  Injectable,
  Module,
  NestInterceptor,
} from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { Observable } from 'rxjs';
import { finalize, tap } from 'rxjs/operators';
import { monitorEventLoopDelay } from 'perf_hooks';

/**
 * Sprint 32 — real runtime metrics for `/api/monitoring/metrics`.
 *
 * Replaces hardcoded `errorRate: 0`, `cpuUsage: 0` etc. with process-wide
 * request/error counters and a real `process.cpuUsage()` delta. Counters are
 * per process and reset on restart.
 */
@Injectable()
export class MetricsService {
  private requests = 0;
  private errors = 0;
  private totalDurationMs = 0;
  private lastDurationMs = 0;
  private lastCpu = process.cpuUsage();
  private lastCpuAt = Date.now();
  private lastCpuPercent = 0;
  private readonly eventLoopHistogram = monitorEventLoopDelay({ resolution: 20 });

  constructor() {
    this.eventLoopHistogram.enable();
  }

  recordRequest(statusCode: number, durationMs: number): void {
    this.requests += 1;
    if (statusCode >= 400) this.errors += 1;
    this.totalDurationMs += Math.max(0, durationMs);
    this.lastDurationMs = Math.max(0, durationMs);
  }

  private sampleCpu(): number {
    const now = Date.now();
    const elapsedMs = now - this.lastCpuAt;
    if (elapsedMs < 250) return this.lastCpuPercent;
    const usage = process.cpuUsage(this.lastCpu);
    this.lastCpu = process.cpuUsage();
    this.lastCpuAt = now;
    const cpuMs = (usage.user + usage.system) / 1000;
    // Normalise by elapsed wall time and core count (single-thread share is
    // more intuitive for a Node process).
    const percent = Math.min(100, Math.max(0, (cpuMs / elapsedMs) * 100));
    this.lastCpuPercent = Math.round(percent * 10) / 10;
    return this.lastCpuPercent;
  }

  snapshot() {
    const cpuUsage = this.sampleCpu();
    const nsToMs = (value: number) =>
      Number.isFinite(value) ? Math.round((value / 1e6) * 100) / 100 : 0;
    return {
      requests: this.requests,
      errors: this.errors,
      errorRate: this.requests > 0 ? Math.round((this.errors / this.requests) * 10000) / 100 : 0,
      avgResponseTimeMs:
        this.requests > 0 ? Math.round((this.totalDurationMs / this.requests) * 100) / 100 : 0,
      lastResponseTimeMs: Math.round(this.lastDurationMs * 100) / 100,
      cpuUsage,
      eventLoopLagMs: {
        p50: nsToMs(this.eventLoopHistogram.percentile(50)),
        p95: nsToMs(this.eventLoopHistogram.percentile(95)),
        p99: nsToMs(this.eventLoopHistogram.percentile(99)),
        max: nsToMs(this.eventLoopHistogram.max),
      },
    };
  }

  reset(): void {
    this.requests = 0;
    this.errors = 0;
    this.totalDurationMs = 0;
    this.lastDurationMs = 0;
    this.lastCpu = process.cpuUsage();
    this.lastCpuAt = Date.now();
    this.lastCpuPercent = 0;
  }
}

@Injectable()
export class HttpMetricsInterceptor implements NestInterceptor {
  constructor(private readonly metrics: MetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const started = Date.now();
    const response = context.switchToHttp().getResponse<{ statusCode?: number }>();
    let recorded = false;
    const record = (statusCode: number) => {
      if (recorded) return;
      recorded = true;
      this.metrics.recordRequest(statusCode, Date.now() - started);
    };
    return next.handle().pipe(
      tap({
        next: () => record(response?.statusCode ?? 200),
        error: (error) => {
          const status =
            error instanceof HttpException
              ? error.getStatus()
              : typeof error?.getStatus === 'function'
                ? error.getStatus()
                : 500;
          record(typeof status === 'number' ? status : 500);
        },
      }),
      finalize(() => record(response?.statusCode ?? 200)),
    );
  }
}

@Global()
@Module({
  providers: [
    MetricsService,
    HttpMetricsInterceptor,
    { provide: APP_INTERCEPTOR, useClass: HttpMetricsInterceptor },
  ],
  exports: [MetricsService],
})
export class MetricsModule {}
