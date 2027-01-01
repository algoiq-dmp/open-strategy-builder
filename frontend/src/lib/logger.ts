export type LogLevel = "DEBUG" | "INFO" | "WARN" | "ERROR" | "FATAL";

interface LogPayload {
  level: LogLevel;
  message: string;
  source: string;
  timestamp: string;
  details?: Record<string, unknown>;
}

const LOG_LEVELS: Record<LogLevel, number> = {
  DEBUG: 0, INFO: 1, WARN: 2, ERROR: 3, FATAL: 4,
};

class Logger {
  private level: LogLevel = "INFO";
  private history: LogPayload[] = [];
  private maxHistory = 500;

  setLevel(level: LogLevel) {
    this.level = level;
  }

  private log(level: LogLevel, message: string, source: string, details?: Record<string, unknown>) {
    if (LOG_LEVELS[level] < LOG_LEVELS[this.level]) return;

    const entry: LogPayload = {
      level, message, source, details,
      timestamp: new Date().toISOString(),
    };

    if (typeof window !== "undefined") {
      const fn = level === "ERROR" || level === "FATAL" ? console.error
        : level === "WARN" ? console.warn
        : console.log;
      fn(`[${level}][${source}] ${message}`, details || "");
    }

    this.history = [entry, ...this.history].slice(0, this.maxHistory);
  }

  debug(message: string, source = "app", details?: Record<string, unknown>) {
    this.log("DEBUG", message, source, details);
  }

  info(message: string, source = "app", details?: Record<string, unknown>) {
    this.log("INFO", message, source, details);
  }

  warn(message: string, source = "app", details?: Record<string, unknown>) {
    this.log("WARN", message, source, details);
  }

  error(message: string, source = "app", details?: Record<string, unknown>) {
    this.log("ERROR", message, source, details);
  }

  fatal(message: string, source = "app", details?: Record<string, unknown>) {
    this.log("FATAL", message, source, details);
  }

  getHistory(level?: LogLevel, source?: string): LogPayload[] {
    let result = this.history;
    if (level) result = result.filter((e) => e.level === level);
    if (source) result = result.filter((e) => e.source === source);
    return result;
  }

  clearHistory() {
    this.history = [];
  }
}

export const logger = new Logger();
