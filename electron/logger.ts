import fs from 'node:fs';
import path from 'node:path';

export type LogLevel = 'info' | 'warn' | 'error';

export interface LogEntry {
  ts: string;
  level: LogLevel;
  scope: string;
  message: string;
  detail?: string;
}

const MAX_RING = 250;
const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB rotating cap

export class AppLogger {
  private ring: LogEntry[] = [];
  private logFilePath: string;
  private lastError: { message: string; stack?: string; ts: string } | null = null;

  constructor(userDataDir: string) {
    const dir = path.join(userDataDir, 'logs');
    fs.mkdirSync(dir, { recursive: true });
    this.logFilePath = path.join(dir, 'sigma-analyse.log');
  }

  getLogFilePath(): string {
    return this.logFilePath;
  }

  getLastError() {
    return this.lastError;
  }

  getRecent(limit = 120): LogEntry[] {
    return this.ring.slice(-Math.max(1, Math.min(MAX_RING, limit)));
  }

  log(level: LogLevel, scope: string, message: string, detail?: string): void {
    const entry: LogEntry = {
      ts: new Date().toISOString(),
      level,
      scope,
      message,
      ...(detail ? { detail: detail.slice(0, 1200) } : {}),
    };
    this.ring.push(entry);
    if (this.ring.length > MAX_RING) this.ring.shift();

    if (level === 'error') {
      this.lastError = { message: `[${scope}] ${message}`, stack: detail, ts: entry.ts };
    }

    try {
      if (fs.existsSync(this.logFilePath) && fs.statSync(this.logFilePath).size > MAX_FILE_BYTES) {
        const bak = `${this.logFilePath}.1`;
        if (fs.existsSync(bak)) fs.unlinkSync(bak);
        fs.renameSync(this.logFilePath, bak);
      }
      const line = `${entry.ts} [${level.toUpperCase()}] [${scope}] ${message}${detail ? ` | ${detail.replace(/\r?\n/g, ' \\n ')}` : ''}\n`;
      fs.appendFileSync(this.logFilePath, line, 'utf8');
    } catch {
      // Never throw from logger!
    }
  }

  info(scope: string, message: string, detail?: string): void {
    this.log('info', scope, message, detail);
  }

  warn(scope: string, message: string, detail?: string): void {
    this.log('warn', scope, message, detail);
  }

  error(scope: string, message: string, err?: unknown): void {
    const detail =
      err instanceof Error
        ? `${err.name}: ${err.message}\n${err.stack ?? ''}`
        : typeof err === 'string'
        ? err
        : err !== undefined
        ? JSON.stringify(err)
        : undefined;
    this.log('error', scope, message, detail);
  }

  readLogTailText(maxBytes = 32768): string {
    try {
      if (!fs.existsSync(this.logFilePath)) return '';
      const stat = fs.statSync(this.logFilePath);
      const fd = fs.openSync(this.logFilePath, 'r');
      try {
        const readLen = Math.min(stat.size, maxBytes);
        const buf = Buffer.alloc(readLen);
        fs.readSync(fd, buf, 0, readLen, stat.size - readLen);
        return buf.toString('utf8');
      } finally {
        fs.closeSync(fd);
      }
    } catch {
      return '';
    }
  }
}
