export type LogContext = Record<string, unknown>;

export type LogLevel =
  | 'TRACE'
  | 'DEBUG'
  | 'INFO'
  | 'WARN'
  | 'ERROR'
  | 'FATAL';

export interface Logger {
  readonly trace: (message: string, context?: LogContext) => void;
  readonly debug: (message: string, context?: LogContext) => void;
  readonly info: (message: string, context?: LogContext) => void;
  readonly warn: (message: string, context?: LogContext) => void;
  readonly error: (message: string, context?: LogContext) => void;
  readonly fatal: (message: string, context?: LogContext) => void;
}

const LOG_LEVELS: readonly LogLevel[] = [
  'TRACE',
  'DEBUG',
  'INFO',
  'WARN',
  'ERROR',
  'FATAL',
];

const LOG_LEVEL_WEIGHTS: Record<LogLevel, number> = {
  TRACE: 10,
  DEBUG: 20,
  INFO: 30,
  WARN: 40,
  ERROR: 50,
  FATAL: 60,
};

const truthyValues = new Set(['1', 'true', 'yes', 'on']);

const parseDebugFlag = (value: string | undefined): boolean => {
  if (!value) {
    return false;
  }

  return truthyValues.has(value.trim().toLowerCase());
};

const parseLogLevel = (value: string | undefined): LogLevel | undefined => {
  if (!value) {
    return undefined;
  }

  const upper = value.trim().toUpperCase();

  if ((LOG_LEVELS as readonly string[]).includes(upper)) {
    return upper as LogLevel;
  }

  return undefined;
};

const envDebugEnabled = parseDebugFlag(process.env.WRITERSBLOCK_DEBUG);
const envLogLevel = parseLogLevel(process.env.WRITERSBLOCK_LOG_LEVEL);

let debugLoggingEnabled = envDebugEnabled;
let currentLogLevel: LogLevel = envLogLevel ?? (debugLoggingEnabled ? 'DEBUG' : 'INFO');
let logLevelExplicitlySet = envLogLevel !== undefined;

export const isDebugLoggingEnabled = (): boolean => debugLoggingEnabled;

export const setDebugLoggingEnabled = (enabled: boolean): void => {
  debugLoggingEnabled = enabled;

  if (!logLevelExplicitlySet) {
    currentLogLevel = enabled ? 'DEBUG' : 'INFO';
  }
};

export const getLogLevel = (): LogLevel => currentLogLevel;

export const setLogLevel = (level: LogLevel): void => {
  currentLogLevel = level;
  logLevelExplicitlySet = true;
};

const formatMessage = (namespace: string | undefined, message: string): string =>
  namespace ? `[${namespace}] ${message}` : message;

const callConsole = (
  method: keyof Console,
  fallback: keyof Console,
  message: string,
  context?: LogContext,
): void => {
  const candidate = console[method];
  const fallbackFn = console[fallback];
  const fn = typeof candidate === 'function' ? candidate : fallbackFn;
  const invoker = typeof fn === 'function' ? fn : console.log;

  if (context !== undefined) {
    invoker(message, context);
  } else {
    invoker(message);
  }
};

const emit = (level: LogLevel, message: string, context?: LogContext): void => {
  switch (level) {
    case 'TRACE': {
      callConsole('trace', 'log', message, context);
      break;
    }
    case 'DEBUG': {
      callConsole('debug', 'log', message, context);
      break;
    }
    case 'INFO': {
      callConsole('info', 'log', message, context);
      break;
    }
    case 'WARN': {
      callConsole('warn', 'error', message, context);
      break;
    }
    case 'ERROR':
    case 'FATAL': {
      callConsole('error', 'log', message, context);
      break;
    }
    default: {
      const exhaustive: never = level;
      throw new Error(`Unsupported log level: ${exhaustive}`);
    }
  }
};

const shouldEmit = (level: LogLevel): boolean => {
  if (!debugLoggingEnabled) {
    return false;
  }

  return LOG_LEVEL_WEIGHTS[level] >= LOG_LEVEL_WEIGHTS[currentLogLevel];
};

const createLevelLogger = (
  namespace: string | undefined,
  level: LogLevel,
): ((message: string, context?: LogContext) => void) => (message, context) => {
  if (!shouldEmit(level)) {
    return;
  }

  emit(level, formatMessage(namespace, message), context);
};

export const createLogger = (namespace?: string): Logger => ({
  trace: createLevelLogger(namespace, 'TRACE'),
  debug: createLevelLogger(namespace, 'DEBUG'),
  info: createLevelLogger(namespace, 'INFO'),
  warn: createLevelLogger(namespace, 'WARN'),
  error: createLevelLogger(namespace, 'ERROR'),
  fatal: createLevelLogger(namespace, 'FATAL'),
});
