import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const loadLogger = async () => import('../index.js');

describe('logger', () => {
  const originalDebugEnv = process.env.WRITERSBLOCK_DEBUG;
  const originalLogLevelEnv = process.env.WRITERSBLOCK_LOG_LEVEL;

  beforeEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    process.env.WRITERSBLOCK_DEBUG = originalDebugEnv;
    process.env.WRITERSBLOCK_LOG_LEVEL = originalLogLevelEnv;
  });

  it('derives the initial flag and level state from the environment', async () => {
    process.env.WRITERSBLOCK_DEBUG = 'true';
    process.env.WRITERSBLOCK_LOG_LEVEL = 'warn';
    const { isDebugLoggingEnabled, getLogLevel } = await loadLogger();

    expect(isDebugLoggingEnabled()).toBe(true);
    expect(getLogLevel()).toBe('WARN');
  });

  it('toggles logging on and off at runtime and defaults to DEBUG when enabled', async () => {
    process.env.WRITERSBLOCK_DEBUG = 'false';
    process.env.WRITERSBLOCK_LOG_LEVEL = undefined;
    const {
      createLogger,
      setDebugLoggingEnabled,
      isDebugLoggingEnabled,
      getLogLevel,
    } = await loadLogger();

    const debug = vi.spyOn(console, 'debug').mockImplementation(() => {});
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const logger = createLogger('test');

    logger.debug('first-debug');
    logger.info('first-info');
    logger.error('first-error');

    expect(debug).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(isDebugLoggingEnabled()).toBe(false);

    setDebugLoggingEnabled(true);

    expect(isDebugLoggingEnabled()).toBe(true);
    expect(getLogLevel()).toBe('DEBUG');

    logger.debug('second-debug', { value: 1 });
    logger.info('second-info', { value: 2 });
    logger.error('second-error', { value: 3 });

    expect(debug).toHaveBeenCalledWith('[test] second-debug', { value: 1 });
    expect(info).toHaveBeenCalledWith('[test] second-info', { value: 2 });
    expect(error).toHaveBeenCalledWith('[test] second-error', { value: 3 });

    setDebugLoggingEnabled(false);
    logger.info('third-info');
    logger.error('third-error');

    expect(info).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(1);
    expect(isDebugLoggingEnabled()).toBe(false);
  });

  it('respects the configured log level while logging is enabled', async () => {
    process.env.WRITERSBLOCK_DEBUG = 'true';
    process.env.WRITERSBLOCK_LOG_LEVEL = undefined;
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

    expect(getLogLevel()).toBe('DEBUG');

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
});
