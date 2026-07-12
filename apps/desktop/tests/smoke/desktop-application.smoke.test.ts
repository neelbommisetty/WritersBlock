import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { describe, expect, it } from 'vitest';

import {
  findInstrumentedExecutable,
  findPlaywrightElectronLoader,
} from './support/instrumented-application.js';
import { JsonLinesEventCollector } from './support/json-lines.js';
import { sanitizedLaunchEnvironment } from '../support/launch-environment.js';

interface Diagnostics {
  readonly main: string[];
  readonly page: string[];
}

function attachPageDiagnostics(page: Page, diagnostics: Diagnostics): void {
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      diagnostics.page.push(`${message.type()}: ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => diagnostics.page.push(`pageerror: ${error.name}`));
}

async function waitForConnectedHealth(page: Page): Promise<void> {
  await expect
    .poll(async () => await page.locator('[role="status"]').textContent(), { timeout: 10_000 })
    .toContain('Desktop connected');
}

describe('instrumented packaged desktop application', () => {
  it('keeps the bridge, renderer, navigation, spaces, and shutdown boundaries intact', async () => {
    const executablePath = await findInstrumentedExecutable();
    let application: ElectronApplication | undefined;
    let collector: JsonLinesEventCollector | undefined;
    let closed = false;

    try {
      application = await electron.launch({
        args: ['-r', findPlaywrightElectronLoader()],
        chromiumSandbox: true,
        env: sanitizedLaunchEnvironment(),
        executablePath,
      });
      const stdout = application.process().stdout;
      if (stdout === null) throw new Error('Instrumented application stdout is unavailable.');
      collector = new JsonLinesEventCollector(stdout);

      const diagnostics: Diagnostics = { main: [], page: [] };
      application.on('console', (message) => {
        if (message.type() === 'error' || message.type() === 'warning') {
          diagnostics.main.push(`${message.type()}: ${message.text()}`);
        }
      });
      application.on('window', (page) => attachPageDiagnostics(page, diagnostics));
      for (const page of application.windows()) attachPageDiagnostics(page, diagnostics);

      const startupEvent = await collector.waitForEvent(
        (event) => event.event === 'desktop.startup.succeeded',
        10_000,
      );
      expect(startupEvent).toMatchObject({
        event: 'desktop.startup.succeeded',
        method: 'BOOT',
        outcome: 'success',
        process: 'main',
        route: 'desktop:startup',
        schemaVersion: 1,
      });

      const page = await application.firstWindow();
      await page.evaluate(() => {
        const scope = globalThis as typeof globalThis & { smokeCspViolations?: string[] };
        scope.smokeCspViolations = [];
        document.addEventListener('securitypolicyviolation', (event) => {
          scope.smokeCspViolations?.push(event.violatedDirective);
        });
      });
      expect(page.url()).toBe('writersblock://app/index.html');

      const mainBoundary = await application.evaluate(({ BrowserWindow, app, session }) => {
        const windows = BrowserWindow.getAllWindows();
        const window = windows[0];
        if (window === undefined) return { windowCount: windows.length };
        const rendererProcessId = window.webContents.getOSProcessId();
        const rendererMetric = app
          .getAppMetrics()
          .find((metric) => metric.pid === rendererProcessId);
        return {
          devToolsOpened: window.webContents.isDevToolsOpened(),
          sandboxed: rendererMetric?.sandboxed,
          sessionMatches:
            window.webContents.session === session.fromPartition('writersblock:renderer'),
          windowCount: windows.length,
        };
      });
      expect(mainBoundary).toEqual({
        devToolsOpened: false,
        sandboxed: true,
        sessionMatches: true,
        windowCount: 1,
      });

      const isolation = await page.evaluate(() => {
        const scope = globalThis as typeof globalThis & Record<string, unknown>;
        return {
          bridgeFrozen: Object.isFrozen(window.writersBlock),
          bridgeKeys: Object.keys(window.writersBlock).sort(),
          bufferType: typeof scope.Buffer,
          electronType: typeof scope.electron,
          processType: typeof scope.process,
          requireType: typeof scope.require,
          webviewApiType: typeof (
            document.createElement('webview') as HTMLElement & {
              getWebContentsId?: unknown;
            }
          ).getWebContentsId,
        };
      });
      expect(isolation).toEqual({
        bridgeFrozen: true,
        bridgeKeys: [
          'cancelImport',
          'confirmImport',
          'createProject',
          'health',
          'onLifecycleStatus',
          'openProject',
          'openRecentProject',
          'previewImport',
          'selectDirectory',
        ],
        bufferType: 'undefined',
        electronType: 'undefined',
        processType: 'undefined',
        requireType: 'undefined',
        webviewApiType: 'undefined',
      });

      const healthEventPromise = collector.waitForEvent(
        (event) => event.event === 'desktop.health.succeeded',
        10_000,
      );
      const health = await page.evaluate(async () => {
        const requestId = crypto.randomUUID();
        return {
          requestId,
          result: await window.writersBlock.health({ protocolVersion: 1, requestId }),
        };
      });
      expect(health.result.ok).toBe(true);
      if (!health.result.ok) throw new Error('Packaged bridge health failed.');
      expect(health.result.value).toMatchObject({
        protocolVersion: 1,
        requestId: health.requestId,
        status: 'ok',
      });
      expect(health.result.value.appVersion).not.toBe('');
      await expect(healthEventPromise).resolves.toMatchObject({
        event: 'desktop.health.succeeded',
        outcome: 'success',
      });
      await waitForConnectedHealth(page);

      for (const space of ['project', 'work', 'collaboration'] as const) {
        const button = page.locator(`[aria-controls="workspace-space-${space}"]`);
        await button.click();
        await expect.poll(async () => await button.getAttribute('aria-pressed')).toBe('true');
        await expect
          .poll(async () => await page.locator(`#workspace-space-${space}`).isVisible())
          .toBe(true);
        expect(await page.locator('.workspace-space[hidden]').count()).toBe(2);
      }

      expect(diagnostics.main).toEqual([]);
      expect(diagnostics.page).toEqual([]);
      expect(
        await page.evaluate(() => {
          const scope = globalThis as typeof globalThis & { smokeCspViolations?: string[] };
          return scope.smokeCspViolations ?? [];
        }),
      ).toEqual([]);

      const trustedUrl = page.url();
      await page.evaluate(() => {
        window.location.href = 'https://example.invalid/smoke';
      });
      await expect.poll(() => page.url()).toBe(trustedUrl);
      expect(
        await page.evaluate(() => window.open('https://example.invalid/smoke', '_blank') === null),
      ).toBe(true);
      expect(application.windows()).toHaveLength(1);
      await expect
        .poll(async () => await page.locator('h1').first().textContent())
        .toBe('WritersBlock');

      const child = application.process();
      const exitPromise = new Promise<{
        code: number | null;
        signal: NodeJS.Signals | null;
      }>((resolve) => {
        child.once('exit', (code, signal) => resolve({ code, signal }));
      });
      collector.close();
      collector = undefined;
      await application.close();
      closed = true;
      const { code, signal } = await exitPromise;
      expect(code).toBe(0);
      expect(signal).toBeNull();
    } finally {
      collector?.close();
      if (application !== undefined && !closed) await application.close().catch(() => undefined);
    }
  }, 60_000);
});
