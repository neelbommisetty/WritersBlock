import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const loadLogger = async () => import('../index.js');

describe('logger', () => {
  const originalEnv = process.env.WRITERSBLOCK_DEBUG;

  beforeEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    process.env.WRITERSBLOCK_DEBUG = originalEnv;
  });

  it('derives the initial flag state from the environment', async () => {
    process.env.WRITERSBLOCK_DEBUG = 'true';
    const { isDebugLoggingEnabled } = await loadLogger();

    expect(isDebugLoggingEnabled()).toBe(true);
  });

  it('toggles logging on and off at runtime', async () => {
    process.env.WRITERSBLOCK_DEBUG = 'false';
    const { createLogger, setDebugLoggingEnabled, isDebugLoggingEnabled } = await loadLogger();
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const logger = createLogger('test');

    logger.info('first');
    logger.error('first-error');

    expect(info).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(isDebugLoggingEnabled()).toBe(false);

    setDebugLoggingEnabled(true);
    logger.info('second', { value: 1 });
    logger.error('second-error', { reason: 'fail' });

    expect(info).toHaveBeenCalledWith('[test] second', { value: 1 });
    expect(error).toHaveBeenCalledWith('[test] second-error', { reason: 'fail' });
    expect(isDebugLoggingEnabled()).toBe(true);

    setDebugLoggingEnabled(false);
    logger.info('third');
    logger.error('third-error');

    expect(info).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(1);
    expect(isDebugLoggingEnabled()).toBe(false);
  });
});
