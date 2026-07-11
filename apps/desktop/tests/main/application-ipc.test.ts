import { randomUUID } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import {
  DESKTOP_CHANNELS,
  DESKTOP_PROTOCOL_VERSION,
  type HealthRequest,
  type HealthResult,
} from '../../src/contracts/desktop-api.js';
import type { ApplicationService } from '../../src/main/application-service.js';
import {
  isAuthorizedApplicationSender,
  publishLifecycleStatus,
  registerApplicationIpc,
  type IpcInvokeEventLike,
  type IpcMainLike,
} from '../../src/main/application-ipc.js';

class FakeIpcMain implements IpcMainLike {
  handler?: (event: IpcInvokeEventLike, input: unknown) => unknown;
  readonly removeHandler = vi.fn();

  handle(channel: string, listener: (event: IpcInvokeEventLike, input: unknown) => unknown): void {
    expect(channel).toBe(DESKTOP_CHANNELS.health);
    this.handler = listener;
  }
}

const validRequest = (): HealthRequest => ({
  protocolVersion: DESKTOP_PROTOCOL_VERSION,
  requestId: randomUUID(),
});

function createService(): ApplicationService {
  return {
    health: vi.fn((request: HealthRequest) =>
      Promise.resolve({
        appVersion: '0.1.0',
        protocolVersion: DESKTOP_PROTOCOL_VERSION,
        requestId: request.requestId,
        status: 'ok' as const,
      }),
    ),
  };
}

async function invoke(
  ipcMain: FakeIpcMain,
  event: IpcInvokeEventLike,
  input: unknown,
): Promise<HealthResult> {
  if (ipcMain.handler === undefined) throw new Error('Expected registered handler');
  return (await ipcMain.handler(event, input)) as HealthResult;
}

describe('main application IPC', () => {
  it('authorizes only the current WebContents main frame', () => {
    const mainFrame = {};
    const webContents = { mainFrame };
    expect(
      isAuthorizedApplicationSender({ sender: webContents, senderFrame: mainFrame }, webContents),
    ).toBe(true);
    expect(isAuthorizedApplicationSender({ sender: {}, senderFrame: mainFrame }, webContents)).toBe(
      false,
    );
    expect(
      isAuthorizedApplicationSender({ sender: webContents, senderFrame: {} }, webContents),
    ).toBe(false);
    expect(
      isAuthorizedApplicationSender({ sender: webContents, senderFrame: mainFrame }, null),
    ).toBe(false);
    expect(
      isAuthorizedApplicationSender(
        { sender: webContents, senderFrame: mainFrame },
        {
          get mainFrame() {
            throw new Error('stale WebContents');
          },
        },
      ),
    ).toBe(false);
  });

  it('routes an authorized valid request through the application service', async () => {
    const ipcMain = new FakeIpcMain();
    const service = createService();
    const request = validRequest();
    registerApplicationIpc({ ipcMain, isAuthorizedSender: () => true, service });

    await expect(invoke(ipcMain, { sender: {}, senderFrame: {} }, request)).resolves.toEqual({
      ok: true,
      value: {
        appVersion: '0.1.0',
        protocolVersion: 1,
        requestId: request.requestId,
        status: 'ok',
      },
    });
    expect(service.health).toHaveBeenCalledOnce();
  });

  it('rejects unauthorized and malformed requests before the service', async () => {
    const ipcMain = new FakeIpcMain();
    const service = createService();
    let authorized = false;
    registerApplicationIpc({ ipcMain, isAuthorizedSender: () => authorized, service });

    const unauthorized = await invoke(ipcMain, { sender: {}, senderFrame: {} }, validRequest());
    expect(unauthorized).toMatchObject({ ok: false, error: { code: 'UNAUTHORIZED_SENDER' } });

    authorized = true;
    const malformed = await invoke(
      ipcMain,
      { sender: {}, senderFrame: {} },
      {
        ...validRequest(),
        unexpected: true,
      },
    );
    expect(malformed).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
    expect(service.health).not.toHaveBeenCalled();
  });

  it('converts sender authorization exceptions into a safe rejection', async () => {
    const ipcMain = new FakeIpcMain();
    const service = createService();
    registerApplicationIpc({
      ipcMain,
      isAuthorizedSender: () => {
        throw new Error('destroyed frame secret');
      },
      service,
    });

    const result = await invoke(ipcMain, { sender: {}, senderFrame: {} }, validRequest());
    expect(result).toMatchObject({ ok: false, error: { code: 'UNAUTHORIZED_SENDER' } });
    expect(JSON.stringify(result)).not.toContain('destroyed frame secret');
    expect(service.health).not.toHaveBeenCalled();
  });

  it('converts malformed service output and thrown secrets into safe errors', async () => {
    const ipcMain = new FakeIpcMain();
    const request = validRequest();
    const health = vi
      .fn<ApplicationService['health']>()
      .mockResolvedValueOnce({
        appVersion: '0.1.0',
        protocolVersion: DESKTOP_PROTOCOL_VERSION,
        requestId: randomUUID(),
        status: 'ok',
      })
      .mockResolvedValueOnce({ requestId: request.requestId } as never)
      .mockRejectedValueOnce(new Error('database-password and stack'));
    registerApplicationIpc({
      ipcMain,
      isAuthorizedSender: () => true,
      service: { health },
    });

    const invalid = await invoke(ipcMain, { sender: {}, senderFrame: {} }, request);
    expect(invalid).toMatchObject({ ok: false, error: { code: 'INVALID_RESPONSE' } });

    const malformed = await invoke(ipcMain, { sender: {}, senderFrame: {} }, request);
    expect(malformed).toMatchObject({ ok: false, error: { code: 'INVALID_RESPONSE' } });

    const failed = await invoke(ipcMain, { sender: {}, senderFrame: {} }, request);
    expect(failed).toMatchObject({ ok: false, error: { code: 'INTERNAL_ERROR' } });
    expect(JSON.stringify(failed)).not.toContain('database-password');
    expect(JSON.stringify(failed)).not.toContain('stack');
  });

  it('removes the exact health handler and validates status events before send', () => {
    const ipcMain = new FakeIpcMain();
    const dispose = registerApplicationIpc({
      ipcMain,
      isAuthorizedSender: () => true,
      service: createService(),
    });
    dispose();
    expect(ipcMain.removeHandler).toHaveBeenCalledWith(DESKTOP_CHANNELS.health);

    const target = { send: vi.fn() };
    publishLifecycleStatus(target, {
      occurredAt: 1_700_000_000_000,
      protocolVersion: 1,
      status: 'ready',
    });
    expect(target.send).toHaveBeenCalledWith(DESKTOP_CHANNELS.lifecycleStatus, {
      occurredAt: 1_700_000_000_000,
      protocolVersion: 1,
      status: 'ready',
    });
    expect(() =>
      publishLifecycleStatus(target, { occurredAt: -1, protocolVersion: 1, status: 'ready' }),
    ).toThrow();
  });
});
