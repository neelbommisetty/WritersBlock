export type LogContext = Record<string, unknown>;

export interface Logger {
  readonly info: (message: string, context?: LogContext) => void;
  readonly error: (message: string, context?: LogContext) => void;
}

const truthyValues = new Set(['1', 'true', 'yes', 'on']);

const parseDebugFlag = (value: string | undefined): boolean => {
  if (!value) {
    return false;
  }

  return truthyValues.has(value.trim().toLowerCase());
};

let debugLoggingEnabled = parseDebugFlag(process.env.WRITERSBLOCK_DEBUG);

export const isDebugLoggingEnabled = (): boolean => debugLoggingEnabled;

export const setDebugLoggingEnabled = (enabled: boolean): void => {
  debugLoggingEnabled = enabled;
};

const formatMessage = (namespace: string | undefined, message: string): string =>
  namespace ? `[${namespace}] ${message}` : message;

const emitInfo = (message: string, context?: LogContext): void => {
  if (typeof console.info === 'function') {
    if (context) {
      console.info(message, context);
    } else {
      console.info(message);
    }
    return;
  }

  if (context) {
    console.log(message, context);
  } else {
    console.log(message);
  }
};

const emitError = (message: string, context?: LogContext): void => {
  if (context) {
    console.error(message, context);
  } else {
    console.error(message);
  }
};

export const createLogger = (namespace?: string): Logger => ({
  info: (message, context) => {
    if (!debugLoggingEnabled) {
      return;
    }

    emitInfo(formatMessage(namespace, message), context);
  },
  error: (message, context) => {
    if (!debugLoggingEnabled) {
      return;
    }

    emitError(formatMessage(namespace, message), context);
  },
});
