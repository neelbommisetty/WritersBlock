import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const loadLogger = async () => import('../index.js');

describe('logger', () => {
  const originalLogLevelEnv = process.env.LOG_LEVEL;
  const originalLegacyLogLevelEnv = process.env.WRITERSBLOCK_LOG_LEVEL;

  beforeEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    if (originalLogLevelEnv === undefined) {
      delete process.env.LOG_LEVEL;
    } else {
      process.env.LOG_LEVEL = originalLogLevelEnv;
    }

    if (originalLegacyLogLevelEnv === undefined) {
      delete process.env.WRITERSBLOCK_LOG_LEVEL;
    } else {
      process.env.WRITERSBLOCK_LOG_LEVEL = originalLegacyLogLevelEnv;
    }
  });

  it('derives the initial level state from the environment', async () => {
    process.env.LOG_LEVEL = 'warn';
    const { isDebugLoggingEnabled, getLogLevel } = await loadLogger();

    expect(isDebugLoggingEnabled()).toBe(false);
    expect(getLogLevel()).toBe('WARN');
  });

  it('treats verbose log levels as enabling debug logging', async () => {
    process.env.LOG_LEVEL = 'trace';
    const { isDebugLoggingEnabled, getLogLevel } = await loadLogger();

    expect(isDebugLoggingEnabled()).toBe(true);
    expect(getLogLevel()).toBe('TRACE');
  });

  it('toggles logging on and off at runtime while retaining info output', async () => {
    delete process.env.LOG_LEVEL;
    delete process.env.WRITERSBLOCK_LOG_LEVEL;
    const {
      createLogger,
      setDebugLoggingEnabled,
      isDebugLoggingEnabled,
      getLogLevel,
    } = await loadLogger();

    const trace = vi.spyOn(console, 'trace').mockImplementation(() => {});
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => {});
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const logger = createLogger('test');

    logger.trace('first-trace');
    logger.debug('first-debug');
    logger.info('first-info');
    logger.error('first-error');

    expect(trace).not.toHaveBeenCalled();
    expect(debug).not.toHaveBeenCalled();
    expect(info).toHaveBeenCalledWith('[test] first-info');
    expect(error).toHaveBeenCalledWith('[test] first-error');
    expect(isDebugLoggingEnabled()).toBe(false);
    expect(getLogLevel()).toBe('INFO');

    setDebugLoggingEnabled(true);

    expect(isDebugLoggingEnabled()).toBe(true);
    expect(getLogLevel()).toBe('TRACE');

    logger.trace('second-trace', { value: 0 });
    logger.debug('second-debug', { value: 1 });
    logger.info('second-info', { value: 2 });
    logger.error('second-error', { value: 3 });

    expect(trace).toHaveBeenCalledWith('[test] second-trace', { value: 0 });
    expect(debug).toHaveBeenCalledWith('[test] second-debug', { value: 1 });
    expect(info).toHaveBeenCalledWith('[test] second-info', { value: 2 });
    expect(error).toHaveBeenCalledWith('[test] second-error', { value: 3 });

    setDebugLoggingEnabled(false);
    logger.trace('third-trace');
    logger.debug('third-debug');
    logger.info('third-info');
    logger.error('third-error');

    expect(trace).toHaveBeenCalledTimes(1);
    expect(debug).toHaveBeenCalledTimes(1);
    expect(info).toHaveBeenCalledTimes(3);
    expect(error).toHaveBeenCalledTimes(3);
    expect(isDebugLoggingEnabled()).toBe(false);
  });

  it('respects the configured log level while logging is enabled', async () => {
    process.env.LOG_LEVEL = 'trace';
    const {
      createLogger,
      setLogLevel,
      getLogLevel,
    } = await loadLogger();

    const debug = vi.spyOn(console, 'debug').mockImplementation(() => {});
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const logger = createLogger('threshold');

    expect(getLogLevel()).toBe('TRACE');

    setLogLevel('WARN');

    logger.debug('skip-debug');
    logger.info('skip-info');
    logger.warn('emit-warn', { reason: 'threshold' });
    logger.error('emit-error');

    expect(debug).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('[threshold] emit-warn', {
      reason: 'threshold',
    });
    expect(error).toHaveBeenCalledWith('[threshold] emit-error');
  });

  it('allows explicit log level overrides even when debug logging is disabled', async () => {
    process.env.LOG_LEVEL = 'trace';

    const {
      createLogger,
      getLogLevel,
      isDebugLoggingEnabled,
      setDebugLoggingEnabled,
    } = await loadLogger();
    const trace = vi.spyOn(console, 'trace').mockImplementation(() => {});

    const logger = createLogger('explicit');
    logger.trace('explicit-trace');

    expect(getLogLevel()).toBe('TRACE');
    expect(isDebugLoggingEnabled()).toBe(true);
    expect(trace).toHaveBeenCalledWith('[explicit] explicit-trace');

    setDebugLoggingEnabled(false);

    logger.trace('still-explicit-trace');

    expect(trace).toHaveBeenCalledWith('[explicit] still-explicit-trace');
  });
});
