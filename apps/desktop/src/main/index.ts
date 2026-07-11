import { join } from 'node:path';

import { app, BrowserWindow, ipcMain } from 'electron';

import { DESKTOP_PROTOCOL_VERSION } from '../contracts/desktop-api.js';
import { createApplicationService } from './application-service.js';
import {
  isAuthorizedApplicationSender,
  publishLifecycleStatus,
  registerApplicationIpc,
} from './application-ipc.js';

function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    height: 900,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      sandbox: true,
    },
    width: 1440,
  });

  window.once('ready-to-show', () => window.show());

  const unregisterIpc = registerApplicationIpc({
    ipcMain,
    isAuthorizedSender: (event) => isAuthorizedApplicationSender(event, window.webContents),
    service: createApplicationService({ getAppVersion: () => app.getVersion() }),
  });
  window.once('closed', unregisterIpc);
  window.webContents.once('did-finish-load', () => {
    publishLifecycleStatus(window.webContents, {
      occurredAt: Date.now(),
      protocolVersion: DESKTOP_PROTOCOL_VERSION,
      status: 'ready',
    });
  });

  const rendererUrl = process.env.ELECTRON_RENDERER_URL;
  if (rendererUrl === undefined) {
    void window.loadFile(join(import.meta.dirname, '../renderer/index.html'));
  } else {
    void window.loadURL(rendererUrl);
  }

  return window;
}

void app.whenReady().then(() => {
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
