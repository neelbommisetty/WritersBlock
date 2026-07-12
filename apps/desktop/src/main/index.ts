import { join } from 'node:path';

import { app, BrowserWindow, dialog, ipcMain, net, protocol, session } from 'electron';

import { DESKTOP_PROTOCOL_VERSION } from '../contracts/desktop-api.js';
import { createApplicationService, type MainApplicationService } from './application-service.js';
import { loadDevelopmentProviderEnvironment } from './agent-runtime/development-provider-environment.js';
import { createAgentModelProviderRegistry } from './agent-runtime/model-provider-registry.js';
import { createProjectAgentRuntime } from './agent-runtime/project-agent-runtime.js';
import { publishLifecycleStatus, registerApplicationIpc } from './application-ipc.js';
import { runApplicationStartup } from './application-startup.js';
import { createDesktopOperationalRecorder, createJsonLinesSink } from './instrumentation/index.js';
import { installPendingSaveCloseGuard } from './pending-save-close-guard.js';
import {
  createProjectLifecycleService,
  type ProjectLifecycleService,
} from './project-lifecycle-service.js';
import { createProjectOnboardingService } from './project-onboarding-service.js';
import { createProjectSession } from './project-session.js';
import type { ProjectSession } from './project-session.js';
import { createNodeRecentProjectRepository } from './recent-projects.js';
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

const operationalEvents = createDesktopOperationalRecorder({
  getAppVersion: () => app.getVersion(),
  sink: createJsonLinesSink({
    writeLine: (line) => {
      process.stdout.write(line);
    },
  }),
});

process.once('SIGTERM', () => app.quit());

async function createMainWindow(
  environment: ActiveRendererEnvironment,
  rendererSession: Electron.Session,
  lifecycle: ProjectLifecycleService,
  projectSession: ProjectSession,
  service: MainApplicationService,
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

  const onboarding = createProjectOnboardingService({
    dialog: {
      async selectDirectory(purpose) {
        if (window.isDestroyed()) return undefined;
        const selection = await dialog.showOpenDialog(window, {
          buttonLabel:
            purpose === 'open'
              ? 'Open project'
              : purpose === 'import'
                ? 'Choose import folder'
                : 'Choose folder',
          properties:
            purpose === 'create' || purpose === 'import-destination'
              ? ['openDirectory', 'createDirectory']
              : ['openDirectory'],
          title:
            purpose === 'import-destination'
              ? 'Choose where to create the imported project'
              : purpose === 'import'
                ? 'Choose a folder to import'
                : purpose === 'open'
                  ? 'Choose a WritersBlock project'
                  : 'Choose an empty project folder',
        });
        return selection.canceled || selection.filePaths.length !== 1
          ? undefined
          : selection.filePaths[0];
      },
    },
    events: operationalEvents,
    lifecycle,
  });
  const unregisterIpc = registerApplicationIpc({
    ipcMain,
    isAuthorizedSender: (event) =>
      isAuthorizedApplicationSender(event, window.webContents, environment.policy),
    onboarding,
    operationalEvents,
    service,
  });
  const removeCloseGuard = installPendingSaveCloseGuard(window, projectSession);
  window.once('closed', () => {
    service.cancelActiveAgentRun();
    removeCloseGuard();
    onboarding.dispose();
    unregisterIpc();
  });
  const trustedRendererReady = new Promise<void>((resolve, reject) => {
    window.webContents.once('did-finish-load', () => {
      if (!environment.policy.isTrustedMainDocument(window.webContents.getURL())) {
        window.close();
        reject(new Error('Renderer did not reach a trusted ready state.'));
        return;
      }
      try {
        publishLifecycleStatus(window.webContents, {
          occurredAt: Date.now(),
          protocolVersion: DESKTOP_PROTOCOL_VERSION,
          status: 'ready',
        });
        resolve();
      } catch {
        reject(new Error('Lifecycle ready publication failed.'));
      }
    });
  });

  try {
    await Promise.all([window.loadURL(environment.entryUrl), trustedRendererReady]);
    return window;
  } catch (error) {
    if (!window.isDestroyed()) window.destroy();
    throw error;
  }
}

const applicationSecurityDisposers: Array<() => void> = [];
let projectLifecycle: ProjectLifecycleService | undefined;

const startupAttempt = operationalEvents.beginStartup();
void runApplicationStartup({
  attempt: startupAttempt,
  start: async () => {
    registerWritersBlockSchemePrivileges(protocol);
    app.enableSandbox();
    await app.whenReady();
    loadDevelopmentProviderEnvironment({ appPath: app.getAppPath(), isPackaged: app.isPackaged });
    const projectSession: ProjectSession = createProjectSession();
    const lifecycle = createProjectLifecycleService({
      events: operationalEvents,
      recentProjects: createNodeRecentProjectRepository(join(app.getPath('userData'), 'state')),
      session: projectSession,
    });
    const agentRuntime = createProjectAgentRuntime({
      beginOperationalAttempt: () => operationalEvents.beginAgentRun(),
      createProjectReadTools: (projectId) => projectSession.createProjectReadTools(projectId),
      models: createAgentModelProviderRegistry(),
      recordAgentExchange: (projectId, command) =>
        projectSession.recordAgentExchange(projectId, command),
    });
    const service = createApplicationService({
      agentRuntime,
      getAppVersion: () => app.getVersion(),
      session: projectSession,
    });
    projectLifecycle = lifecycle;
    try {
      lifecycle.openRecent();
    } catch {
      // A stale recent project is a recoverable onboarding state, not an application startup failure.
    }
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

    await createMainWindow(environment, rendererSession, lifecycle, projectSession, service);
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        if (projectLifecycle !== undefined) {
          void createMainWindow(
            environment,
            rendererSession,
            projectLifecycle,
            projectSession,
            service,
          ).catch(() => undefined);
        }
      }
    });
  },
}).then((started) => {
  if (!started) {
    app.quit();
  }
});

app.once('will-quit', () => {
  try {
    projectLifecycle?.close();
  } catch {
    // The process is already terminating; the store retains recovery evidence for the next open.
  }
  for (const dispose of applicationSecurityDisposers.reverse()) dispose();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
