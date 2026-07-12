import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  loadRepositoryState,
  loadToolchainBaseline,
  parseToolchainBaseline,
  type RepositoryState,
  type ToolchainBaseline,
  validateToolchainBaseline,
} from './verify-desktop-toolchain.js';

const root = resolve(import.meta.dirname, '..');
const baseline = loadToolchainBaseline(root);
const repository = loadRepositoryState(root);

function cloneBaseline(): ToolchainBaseline {
  return structuredClone(baseline);
}

function cloneRepository(): RepositoryState {
  return structuredClone(repository);
}

function expectCode(errors: readonly string[], code: string): void {
  expect(errors.some((error) => error.startsWith(`${code} `))).toBe(true);
}

describe('desktop toolchain compatibility baseline', () => {
  it('accepts the reviewed baseline and current workspace declarations', () => {
    expect(validateToolchainBaseline(baseline, repository)).toEqual([]);
  });

  it('rejects a verifier running outside the exact Node patch', () => {
    const candidate = cloneRepository();
    candidate.runtimeNodeVersion = '26.0.0';
    expectCode(validateToolchainBaseline(baseline, candidate), 'runtime-node-drift');
  });

  it('rejects a development Node below selected package engine floors', () => {
    const candidate = cloneBaseline();
    candidate.development.nodeVersion = '22.11.0';
    const errors = validateToolchainBaseline(candidate, repository);
    expectCode(errors, 'development-node-outside-range');
    expectCode(errors, 'package-node-incompatible');
  });

  it('rejects Vite 8 for electron-vite 5', () => {
    const candidate = cloneBaseline();
    candidate.packages.vite.version = '8.1.4';
    const errors = validateToolchainBaseline(candidate, repository);
    expectCode(errors, 'package-outside-policy');
    expectCode(errors, 'peer-incompatible');
  });

  it('rejects unreviewed plugin-react and Vitest major lines', () => {
    const candidate = cloneBaseline();
    candidate.packages['@vitejs/plugin-react'].version = '6.0.3';
    candidate.packages.vitest.version = '5.0.0';
    const errors = validateToolchainBaseline(candidate, repository);
    expect(errors.filter((error) => error.startsWith('package-outside-policy '))).toHaveLength(2);
  });

  it('rejects React and React DOM version drift', () => {
    const candidate = cloneBaseline();
    candidate.packages['react-dom'].version = '19.2.6';
    expectCode(validateToolchainBaseline(candidate, repository), 'react-version-mismatch');
  });

  it('rejects unreviewed React declaration versions', () => {
    const candidate = cloneBaseline();
    candidate.packages['@types/react'].version = '20.0.0';
    const errors = validateToolchainBaseline(candidate, repository);
    expectCode(errors, 'package-outside-policy');
    expectCode(errors, 'peer-incompatible');
  });

  it('rejects Node types from a newer major', () => {
    const candidate = cloneBaseline();
    candidate.packages['@types/node'].version = '24.13.3';
    expectCode(validateToolchainBaseline(candidate, repository), 'node-types-major-mismatch');
  });

  it('rejects ranges, prereleases, and unapproved licenses as exact pins', () => {
    const candidate = cloneBaseline();
    candidate.packages.electron.version = '^43.1.0';
    candidate.packages.playwright.version = '1.62.0-beta.1';
    candidate.packages.zod.license = 'GPL-3.0-only';
    const errors = validateToolchainBaseline(candidate, repository);
    expectCode(errors, 'package-version-not-exact');
    expectCode(errors, 'license-not-approved');
  });

  it('rejects an undocumented Electron bundled-Node exception', () => {
    const candidate = cloneBaseline();
    candidate.electronRuntime.usesBundledNode = false;
    candidate.electronRuntime.embeddedNodeVersion = candidate.development.nodeVersion;
    candidate.electronRuntime.source = 'https://example.com';
    candidate.electronRuntime.rationale = '';
    expectCode(
      validateToolchainBaseline(candidate, repository),
      'electron-runtime-exception-invalid',
    );
  });

  it('rejects persistence capability drift or native-addon requirements', () => {
    const candidate = cloneBaseline();
    candidate.persistenceRuntime.driver = 'better-sqlite3';
    candidate.persistenceRuntime.nativeAddon = true;
    expectCode(validateToolchainBaseline(candidate, repository), 'persistence-runtime-invalid');
  });

  it('rejects dependency declarations that drift from exact repository tools', () => {
    const candidate = cloneRepository();
    const rootManifest = candidate.manifests.find((entry) => entry.path === 'package.json');
    if (rootManifest === undefined || rootManifest.manifest.devDependencies === undefined) {
      throw new Error('Expected root devDependencies fixture');
    }
    rootManifest.manifest.devDependencies.vitest = '^4.1.10';
    expectCode(validateToolchainBaseline(baseline, candidate), 'workspace-exact-version-drift');
  });

  it('rejects wildcard declarations for any selected desktop dependency', () => {
    const candidate = cloneRepository();
    const domainManifest = candidate.manifests.find((entry) =>
      entry.path.includes('writing-project-domain'),
    );
    if (domainManifest?.manifest.dependencies === undefined) {
      throw new Error('Expected domain dependencies fixture');
    }
    domainManifest.manifest.dependencies.zod = '*';
    expectCode(validateToolchainBaseline(baseline, candidate), 'workspace-exact-version-drift');
  });

  it('rejects duplicate dependency declarations across manifest sections', () => {
    const candidate = cloneRepository();
    const rootManifest = candidate.manifests.find((entry) => entry.path === 'package.json');
    if (rootManifest === undefined || rootManifest.manifest.devDependencies === undefined) {
      throw new Error('Expected root devDependencies fixture');
    }
    rootManifest.manifest.dependencies = { electron: baseline.packages.electron.version };
    rootManifest.manifest.devDependencies.electron = baseline.packages.electron.version;
    expectCode(validateToolchainBaseline(baseline, candidate), 'workspace-dependency-duplicate');
  });

  it('rejects a missing required React declaration package', () => {
    const candidate = cloneBaseline();
    delete candidate.packages['@types/react-dom'];
    expectCode(validateToolchainBaseline(candidate, repository), 'required-package-missing');
  });

  it('requires the reviewed AI SDK runtime and direct provider declarations', () => {
    const missingBaseline = cloneBaseline();
    delete missingBaseline.packages.ai;
    delete missingBaseline.packages['@ai-sdk/openai'];
    const baselineErrors = validateToolchainBaseline(missingBaseline, cloneRepository());
    expectCode(baselineErrors, 'required-package-missing');

    const missingWorkspaceDependencies = cloneRepository();
    const desktopManifest = missingWorkspaceDependencies.manifests.find(
      (entry) => entry.path === 'apps/desktop/package.json',
    );
    if (desktopManifest?.manifest.dependencies === undefined) {
      throw new Error('Expected desktop dependencies fixture');
    }
    delete desktopManifest.manifest.dependencies.ai;
    delete desktopManifest.manifest.dependencies['@ai-sdk/openai'];
    expectCode(
      validateToolchainBaseline(baseline, missingWorkspaceDependencies),
      'workspace-package-missing',
    );
  });

  it('requires exact React declaration specs when the desktop workspace declares them', () => {
    const candidate = cloneRepository();
    candidate.manifests.push({
      path: 'apps/desktop/package.json',
      manifest: {
        engines: { node: baseline.development.nodeRange },
        devDependencies: {
          '@types/react': '^19.2.17',
          '@types/react-dom': baseline.packages['@types/react-dom'].version,
        },
      },
    });
    expectCode(validateToolchainBaseline(baseline, candidate), 'workspace-exact-version-drift');
  });

  it('requires every approved package in the canonical desktop manifest', () => {
    const candidate = cloneRepository();
    const desktopManifest = candidate.manifests.find(
      (entry) => entry.path === 'apps/desktop/package.json',
    );
    const rootManifest = candidate.manifests.find((entry) => entry.path === 'package.json');
    if (
      desktopManifest?.manifest.devDependencies === undefined ||
      rootManifest?.manifest.devDependencies === undefined
    ) {
      throw new Error('Expected desktop and root devDependencies fixtures');
    }
    rootManifest.manifest.devDependencies['@types/react-dom'] =
      desktopManifest.manifest.devDependencies['@types/react-dom'];
    delete desktopManifest.manifest.devDependencies['@types/react-dom'];
    expectCode(validateToolchainBaseline(baseline, candidate), 'workspace-package-missing');
  });

  it('requires the desktop workspace at its canonical path and package name', () => {
    const missing = cloneRepository();
    missing.manifests = missing.manifests.filter(
      (entry) => entry.path !== 'apps/desktop/package.json',
    );
    expectCode(validateToolchainBaseline(baseline, missing), 'required-workspace-missing');

    const renamed = cloneRepository();
    const desktopManifest = renamed.manifests.find(
      (entry) => entry.path === 'apps/desktop/package.json',
    );
    if (desktopManifest === undefined) throw new Error('Expected desktop manifest fixture');
    desktopManifest.manifest.name = '@writers-block/renamed-desktop';
    expectCode(validateToolchainBaseline(baseline, renamed), 'workspace-name-drift');
  });

  it('rejects a missing exact verifier dependency declaration', () => {
    const candidate = cloneRepository();
    const rootManifest = candidate.manifests.find((entry) => entry.path === 'package.json');
    if (rootManifest === undefined || rootManifest.manifest.devDependencies === undefined) {
      throw new Error('Expected root devDependencies fixture');
    }
    delete rootManifest.manifest.devDependencies.semver;
    expectCode(validateToolchainBaseline(baseline, candidate), 'repository-exact-package-missing');
  });

  it('reports malformed snapshot fields with a stable path', () => {
    const candidate = structuredClone(baseline) as unknown as {
      packages: { electron: { source?: string } };
    };
    delete candidate.packages.electron.source;
    expect(() => parseToolchainBaseline(candidate)).toThrow(
      'baseline-shape-invalid packages.electron.source: expected string',
    );
  });
});
