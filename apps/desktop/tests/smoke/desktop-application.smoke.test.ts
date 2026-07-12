import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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

async function selectNextDirectory(
  application: ElectronApplication,
  directoryPath: string,
): Promise<void> {
  await application.evaluate(({ dialog }, selectedDirectory) => {
    Reflect.set(dialog, 'showOpenDialog', () =>
      Promise.resolve({
        canceled: false,
        filePaths: [selectedDirectory],
      }),
    );
  }, directoryPath);
}

describe('instrumented packaged desktop application', () => {
  it('keeps the bridge, renderer, navigation, spaces, and shutdown boundaries intact', async () => {
    const executablePath = await findInstrumentedExecutable();
    const smokeRoot = await mkdtemp(join(tmpdir(), 'writersblock-onboarding-smoke-'));
    const userDataDirectory = join(smokeRoot, 'user-data');
    const createdProjectDirectory = join(smokeRoot, 'created-project');
    const importSourceDirectory = join(smokeRoot, 'import-source');
    const importDestinationParent = join(smokeRoot, 'imported-projects');
    const sourceManuscript = 'The tide turned under a copper sky.';
    await Promise.all([
      mkdir(userDataDirectory),
      mkdir(createdProjectDirectory),
      mkdir(importSourceDirectory),
      mkdir(importDestinationParent),
    ]);
    await writeFile(join(importSourceDirectory, 'chapter-one.md'), sourceManuscript, 'utf8');
    let application: ElectronApplication | undefined;
    let collector: JsonLinesEventCollector | undefined;
    let closed = false;

    try {
      application = await electron.launch({
        args: ['-r', findPlaywrightElectronLoader(), `--user-data-dir=${userDataDirectory}`],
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
      const actualUserDataDirectory = await application.evaluate(({ app }) =>
        app.getPath('userData'),
      );
      expect(await realpath(actualUserDataDirectory)).toBe(await realpath(userDataDirectory));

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
          'cancelAgent',
          'cancelImport',
          'confirmImport',
          'createProject',
          'decideProposal',
          'health',
          'listArtifactVersions',
          'listProjectArtifacts',
          'onLifecycleStatus',
          'openProject',
          'openRecentProject',
          'previewImport',
          'readArtifact',
          'restoreArtifactVersion',
          'runAgent',
          'saveArtifact',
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

      await expect
        .poll(async () => await page.getByRole('button', { name: 'Create a project' }).isEnabled())
        .toBe(true);
      await selectNextDirectory(application, createdProjectDirectory);
      await page.getByRole('button', { name: 'Create a project' }).click();
      await page.getByLabel('Project name').fill('Smoke Test Novel');
      const createEventPromise = collector.waitForEvent(
        (event) => event.event === 'desktop.project.create.succeeded',
        10_000,
      );
      await page.getByRole('button', { name: 'Create project' }).click();
      await expect.poll(async () => await page.getByText('Project open').isVisible()).toBe(true);
      await expect
        .poll(async () => await page.getByText('Smoke Test Novel').isVisible())
        .toBe(true);
      const createEvent = await createEventPromise;
      if (!('projectId' in createEvent) || createEvent.projectId === undefined) {
        throw new Error('Packaged create event omitted the project ID.');
      }
      expect(await readFile(join(createdProjectDirectory, 'writersblock.json'), 'utf8')).toContain(
        createEvent.projectId,
      );

      await selectNextDirectory(application, createdProjectDirectory);
      const openEventPromise = collector.waitForEvent(
        (event) => event.event === 'desktop.project.open.succeeded',
        10_000,
      );
      const opened = await page.evaluate(async () => {
        const selectionRequestId = crypto.randomUUID();
        const selected = await window.writersBlock.selectDirectory({
          protocolVersion: 1,
          purpose: 'open',
          requestId: selectionRequestId,
        });
        if (!selected.ok || selected.value === null) return { opened: null, selected };
        return {
          opened: await window.writersBlock.openProject({
            directoryGrantId: selected.value.grantId,
            protocolVersion: 1,
            requestId: crypto.randomUUID(),
          }),
          selected,
        };
      });
      expect(opened.opened).toMatchObject({ ok: true, value: { name: 'Smoke Test Novel' } });
      const openEvent = await openEventPromise;

      const recentEventPromise = collector.waitForEvent(
        (event) => event.event === 'desktop.project.recent.succeeded',
        10_000,
      );
      const recent = await page.evaluate(async () =>
        window.writersBlock.openRecentProject({
          protocolVersion: 1,
          requestId: crypto.randomUUID(),
        }),
      );
      expect(recent).toMatchObject({ ok: true, value: { name: 'Smoke Test Novel' } });
      const recentEvent = await recentEventPromise;

      await selectNextDirectory(application, importSourceDirectory);
      const sourceSelectionEventPromise = collector.waitForEvent(
        (event) =>
          event.event === 'desktop.directory.selection.succeeded' && event.purpose === 'import',
        10_000,
      );
      const previewEventPromise = collector.waitForEvent(
        (event) => event.event === 'desktop.import.preview.succeeded',
        10_000,
      );
      const previewed = await page.evaluate(async () => {
        const selected = await window.writersBlock.selectDirectory({
          protocolVersion: 1,
          purpose: 'import',
          requestId: crypto.randomUUID(),
        });
        if (!selected.ok || selected.value === null) return { preview: null, selected };
        return {
          preview: await window.writersBlock.previewImport({
            directoryGrantId: selected.value.grantId,
            protocolVersion: 1,
            requestId: crypto.randomUUID(),
          }),
          selected,
        };
      });
      expect(previewed.preview).toMatchObject({
        ok: true,
        value: { counts: { included: 1, supported: 1 } },
      });
      if (previewed.preview === null || !previewed.preview.ok) {
        throw new Error('Packaged onboarding preview failed.');
      }
      expect(JSON.stringify(previewed.preview)).not.toContain(importSourceDirectory);
      expect(JSON.stringify(previewed.preview)).not.toContain(sourceManuscript);
      const sourceSelectionEvent = await sourceSelectionEventPromise;
      const previewEvent = await previewEventPromise;

      await selectNextDirectory(application, importDestinationParent);
      const destinationSelectionEventPromise = collector.waitForEvent(
        (event) =>
          event.event === 'desktop.directory.selection.succeeded' &&
          event.purpose === 'import-destination',
        10_000,
      );
      const confirmEventPromise = collector.waitForEvent(
        (event) => event.event === 'desktop.import.confirm.succeeded',
        10_000,
      );
      const confirmed = await page.evaluate(async (preview) => {
        const destination = await window.writersBlock.selectDirectory({
          protocolVersion: 1,
          purpose: 'import-destination',
          requestId: crypto.randomUUID(),
        });
        if (!destination.ok || destination.value === null) {
          return { destination, result: null };
        }
        return {
          destination,
          result: await window.writersBlock.confirmImport({
            corrections: preview.value.items.map(
              ({ artifactType, id, included, order, targetRelativePath, title }) => ({
                artifactType,
                id,
                included,
                order,
                targetRelativePath,
                title,
              }),
            ),
            destinationGrantId: destination.value.grantId,
            destinationName: 'Imported Smoke Novel',
            previewId: preview.value.previewId,
            projectDescription: null,
            projectName: 'Imported Smoke Novel',
            protocolVersion: 1,
            requestId: crypto.randomUUID(),
          }),
        };
      }, previewed.preview);
      expect(confirmed.result).toMatchObject({
        ok: true,
        value: { artifactCount: 1, name: 'Imported Smoke Novel' },
      });
      const destinationSelectionEvent = await destinationSelectionEventPromise;
      const confirmEvent = await confirmEventPromise;
      if (!('projectId' in confirmEvent) || confirmEvent.projectId === undefined) {
        throw new Error('Packaged import event omitted the project ID.');
      }
      expect(await readFile(join(importSourceDirectory, 'chapter-one.md'), 'utf8')).toBe(
        sourceManuscript,
      );
      expect(
        await readFile(
          join(importDestinationParent, 'Imported Smoke Novel', 'writersblock.json'),
          'utf8',
        ),
      ).toContain(confirmEvent.projectId);

      const cancelEventPromise = collector.waitForEvent(
        (event) => event.event === 'desktop.import.cancel.succeeded',
        10_000,
      );
      const cancelled = await page.evaluate(async () =>
        window.writersBlock.cancelImport({
          protocolVersion: 1,
          requestId: crypto.randomUUID(),
          targetRequestId: crypto.randomUUID(),
        }),
      );
      expect(cancelled).toMatchObject({ ok: true, value: { cancelled: false } });
      const cancelEvent = await cancelEventPromise;

      const onboardingEvents = [
        createEvent,
        openEvent,
        recentEvent,
        sourceSelectionEvent,
        previewEvent,
        destinationSelectionEvent,
        confirmEvent,
        cancelEvent,
      ];
      const serializedOnboardingEvents = JSON.stringify(onboardingEvents);
      expect(serializedOnboardingEvents).not.toContain(smokeRoot);
      expect(serializedOnboardingEvents).not.toContain(sourceManuscript);
      expect(serializedOnboardingEvents).not.toMatch(/requestId|grantId|previewId|content|path/iu);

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
      await rm(smokeRoot, { force: true, recursive: true });
    }
  }, 60_000);
});
