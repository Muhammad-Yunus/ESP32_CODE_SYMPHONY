export type LogLevel = 'info' | 'warn' | 'error' | 'debug';

export interface ServerLogEntry {
  id: number;
  level: LogLevel;
  scope: string;
  message: string;
  meta?: Record<string, unknown>;
  timestamp: string;
}

const MAX_BUFFER = 300;
const buffer: ServerLogEntry[] = [];
let nextId = 1;

function emit(level: LogLevel, scope: string, message: string, meta?: Record<string, unknown>) {
  const entry: ServerLogEntry = {
    id: nextId++,
    level,
    scope,
    message,
    ...(meta && Object.keys(meta).length > 0 ? { meta } : {}),
    timestamp: new Date().toISOString(),
  };
  buffer.push(entry);
  if (buffer.length > MAX_BUFFER) {
    buffer.shift();
  }

  const metaStr = entry.meta ? ` ${JSON.stringify(entry.meta)}` : '';
  const line = `[${entry.timestamp}] [${level.toUpperCase()}] [${scope}] ${message}${metaStr}`;
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info: (scope: string, message: string, meta?: Record<string, unknown>) =>
    emit('info', scope, message, meta),
  warn: (scope: string, message: string, meta?: Record<string, unknown>) =>
    emit('warn', scope, message, meta),
  error: (scope: string, message: string, meta?: Record<string, unknown>) =>
    emit('error', scope, message, meta),
  debug: (scope: string, message: string, meta?: Record<string, unknown>) =>
    emit('debug', scope, message, meta),
  getRecent: (limit = 100): ServerLogEntry[] => buffer.slice(-Math.max(1, Math.min(limit, MAX_BUFFER))),
};
