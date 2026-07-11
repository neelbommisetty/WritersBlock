import { join } from 'node:path';

import { app, BrowserWindow, ipcMain, net, protocol, session } from 'electron';

import { DESKTOP_PROTOCOL_VERSION } from '../contracts/desktop-api.js';
import { createApplicationService } from './application-service.js';
import { publishLifecycleStatus, registerApplicationIpc } from './application-ipc.js';
import {
  createActiveRendererEnvironment,
  createHardenedWebPreferences,
  installDefaultDenySessionPolicy,
  installDefaultDenyWebContentsPolicy,
  installDevelopmentContentSecurityPolicy,
  installProductionProtocol,
  registerWritersBlockSchemePrivileges,
  RENDERER_SESSION_PARTITION,
  type ActiveRendererEnvironment,
} from './security/electron-security.js';
import { isAuthorizedApplicationSender } from './security/web-contents-policy.js';

registerWritersBlockSchemePrivileges(protocol);
app.enableSandbox();

async function createMainWindow(
  environment: ActiveRendererEnvironment,
  rendererSession: Electron.Session,
): Promise<BrowserWindow> {
  const window = new BrowserWindow({
    height: 900,
    show: false,
    webPreferences: createHardenedWebPreferences({
      mode: environment.mode,
      preloadPath: join(import.meta.dirname, '../preload/index.cjs'),
      rendererSession,
    }),
    width: 1440,
  });

  window.once('ready-to-show', () => {
    if (environment.policy.isTrustedMainDocument(window.webContents.getURL())) window.show();
    else window.close();
  });

  const unregisterIpc = registerApplicationIpc({
    ipcMain,
    isAuthorizedSender: (event) =>
      isAuthorizedApplicationSender(event, window.webContents, environment.policy),
    service: createApplicationService({ getAppVersion: () => app.getVersion() }),
  });
  window.once('closed', unregisterIpc);
  window.webContents.once('did-finish-load', () => {
    if (!environment.policy.isTrustedMainDocument(window.webContents.getURL())) {
      window.close();
      return;
    }
    publishLifecycleStatus(window.webContents, {
      occurredAt: Date.now(),
      protocolVersion: DESKTOP_PROTOCOL_VERSION,
      status: 'ready',
    });
  });

  try {
    await window.loadURL(environment.entryUrl);
    return window;
  } catch (error) {
    if (!window.isDestroyed()) window.destroy();
    throw error;
  }
}

const applicationSecurityDisposers: Array<() => void> = [];

void app
  .whenReady()
  .then(async () => {
    const environment = createActiveRendererEnvironment({
      developmentUrl: process.env.ELECTRON_RENDERER_URL,
      isPackaged: app.isPackaged,
    });
    const rendererSession = session.fromPartition(RENDERER_SESSION_PARTITION);
    applicationSecurityDisposers.push(installDefaultDenySessionPolicy(rendererSession));
    if (environment.mode === 'production') {
      applicationSecurityDisposers.push(
        installProductionProtocol({
          contentSecurityPolicy: environment.contentSecurityPolicy,
          fetchFile: (url) => net.fetch(url),
          protocol: rendererSession.protocol,
          rendererRoot: join(import.meta.dirname, '../renderer'),
        }),
      );
    } else {
      applicationSecurityDisposers.push(
        installDevelopmentContentSecurityPolicy({
          contentSecurityPolicy: environment.contentSecurityPolicy,
          session: rendererSession,
          trustedMainDocumentUrl: environment.entryUrl,
        }),
      );
    }

    app.on('web-contents-created', (_event, contents) => {
      const dispose = installDefaultDenyWebContentsPolicy(contents, environment.policy);
      contents.once('destroyed', dispose);
    });

    await createMainWindow(environment, rendererSession);
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        void createMainWindow(environment, rendererSession).catch(() => undefined);
      }
    });
  })
  .catch(() => {
    app.quit();
  });

app.once('will-quit', () => {
  for (const dispose of applicationSecurityDisposers.reverse()) dispose();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
