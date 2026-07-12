import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import semver from 'semver';

export interface ToolPackage {
  version: string;
  allowedRange: string;
  license: string;
  engines?: { node?: string };
  peers?: Record<string, string>;
  source: string;
}

export interface ToolchainBaseline {
  schemaVersion: number;
  reviewedAt: string;
  development: {
    nodeVersion: string;
    nodeRange: string;
    packageManager: string;
  };
  electronRuntime: {
    electronVersion: string;
    embeddedNodeVersion: string;
    usesBundledNode: boolean;
    source: string;
    rationale: string;
  };
  persistenceRuntime: {
    driver: string;
    ownership: string;
    developmentSqliteVersion: string;
    electronSqliteVersion: string;
    nativeAddon: boolean;
    extensionLoading: boolean;
    fts5Required: boolean;
    backupStrategy: string;
    source: string;
    rationale: string;
  };
  allowedLicenses: string[];
  verifierDependencies: Record<string, ToolPackage>;
  packages: Record<string, ToolPackage>;
}

interface PackageManifest {
  name?: string;
  packageManager?: string;
  engines?: { node?: string };
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

export interface RepositoryManifest {
  path: string;
  manifest: PackageManifest;
}

export interface RepositoryState {
  runtimeNodeVersion: string;
  nvmNodeVersion: string;
  packageManager: string;
  nodeRange: string;
  manifests: RepositoryManifest[];
}

const REQUIRED_PACKAGES = [
  '@ai-sdk/openai',
  '@electron/fuses',
  '@types/node',
  '@types/react',
  '@types/react-dom',
  '@vitejs/plugin-react',
  'electron',
  'electron-builder',
  'electron-vite',
  'ai',
  'playwright',
  'react',
  'react-dom',
  'typescript',
  'vite',
  'vitest',
  'zod',
] as const;

const REQUIRED_REPOSITORY_PACKAGES = [
  '@ai-sdk/openai',
  '@electron/fuses',
  '@types/node',
  '@types/react',
  '@types/react-dom',
  '@types/semver',
  '@vitejs/plugin-react',
  'electron',
  'electron-builder',
  'electron-vite',
  'ai',
  'playwright',
  'react',
  'react-dom',
  'semver',
  'typescript',
  'vite',
  'vitest',
  'zod',
] as const;

const REQUIRED_WORKSPACES = new Map([
  ['apps/desktop/package.json', '@writers-block/desktop'],
  ['libs/writing-project-domain/package.json', '@writers-block/writing-project-domain'],
  ['libs/writing-project-store/package.json', '@writers-block/writing-project-store'],
]);

const REQUIRED_DESKTOP_DEPENDENCIES = {
  dependencies: ['@ai-sdk/openai', 'ai', 'react', 'react-dom', 'zod'],
  devDependencies: [
    '@electron/fuses',
    '@types/node',
    '@types/react',
    '@types/react-dom',
    '@vitejs/plugin-react',
    'electron',
    'electron-builder',
    'electron-vite',
    'playwright',
    'typescript',
    'vite',
    'vitest',
  ],
} as const;

const ELECTRON_EMBEDDED_NODE_BY_VERSION: Readonly<Record<string, string>> = {
  '43.1.0': '24.18.0',
};

function isStableExactVersion(value: string): boolean {
  return semver.valid(value) === value && semver.prerelease(value) === null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireRecord(value: unknown, path: string): asserts value is Record<string, unknown> {
  if (!isRecord(value)) throw new Error(`baseline-shape-invalid ${path}: expected object`);
}

function requireString(value: unknown, path: string): asserts value is string {
  if (typeof value !== 'string') throw new Error(`baseline-shape-invalid ${path}: expected string`);
}

export function parseToolchainBaseline(value: unknown): ToolchainBaseline {
  requireRecord(value, 'root');
  requireRecord(value.development, 'development');
  requireString(value.development.nodeVersion, 'development.nodeVersion');
  requireString(value.development.nodeRange, 'development.nodeRange');
  requireString(value.development.packageManager, 'development.packageManager');
  requireRecord(value.electronRuntime, 'electronRuntime');
  requireString(value.electronRuntime.electronVersion, 'electronRuntime.electronVersion');
  requireString(value.electronRuntime.embeddedNodeVersion, 'electronRuntime.embeddedNodeVersion');
  requireString(value.electronRuntime.source, 'electronRuntime.source');
  requireString(value.electronRuntime.rationale, 'electronRuntime.rationale');
  if (typeof value.electronRuntime.usesBundledNode !== 'boolean') {
    throw new Error('baseline-shape-invalid electronRuntime.usesBundledNode: expected boolean');
  }
  requireRecord(value.persistenceRuntime, 'persistenceRuntime');
  for (const field of [
    'driver',
    'ownership',
    'developmentSqliteVersion',
    'electronSqliteVersion',
    'backupStrategy',
    'source',
    'rationale',
  ] as const) {
    requireString(value.persistenceRuntime[field], `persistenceRuntime.${field}`);
  }
  for (const field of ['nativeAddon', 'extensionLoading', 'fts5Required'] as const) {
    if (typeof value.persistenceRuntime[field] !== 'boolean') {
      throw new Error(`baseline-shape-invalid persistenceRuntime.${field}: expected boolean`);
    }
  }
  if (
    !Array.isArray(value.allowedLicenses) ||
    !value.allowedLicenses.every((item) => typeof item === 'string')
  ) {
    throw new Error('baseline-shape-invalid allowedLicenses: expected string array');
  }

  for (const groupName of ['packages', 'verifierDependencies'] as const) {
    const group = value[groupName];
    requireRecord(group, groupName);
    for (const [packageName, metadata] of Object.entries(group)) {
      const path = `${groupName}.${packageName}`;
      requireRecord(metadata, path);
      for (const field of ['version', 'allowedRange', 'license', 'source'] as const) {
        requireString(metadata[field], `${path}.${field}`);
      }
      for (const nestedField of ['engines', 'peers'] as const) {
        const nested = metadata[nestedField];
        if (nested === undefined) continue;
        requireRecord(nested, `${path}.${nestedField}`);
        for (const [name, range] of Object.entries(nested)) {
          requireString(range, `${path}.${nestedField}.${name}`);
        }
      }
    }
  }
  return value as unknown as ToolchainBaseline;
}

interface DependencyEntry {
  section: 'dependencies' | 'devDependencies' | 'peerDependencies';
  name: string;
  specifier: string;
}

function dependencyEntries(manifest: PackageManifest): DependencyEntry[] {
  const entries: DependencyEntry[] = [];
  for (const section of ['dependencies', 'devDependencies', 'peerDependencies'] as const) {
    for (const [name, specifier] of Object.entries(manifest[section] ?? {})) {
      entries.push({ section, name, specifier });
    }
  }
  return entries;
}

export function validateToolchainBaseline(
  baseline: ToolchainBaseline,
  repository: RepositoryState,
): string[] {
  const errors: string[] = [];
  const add = (code: string, path: string, message: string): void => {
    errors.push(`${code} ${path}: ${message}`);
  };

  if (baseline.schemaVersion !== 1) {
    add('schema-version-invalid', 'schemaVersion', 'Expected schema version 1');
  }
  if (!isStableExactVersion(baseline.development.nodeVersion)) {
    add('development-node-not-exact', 'development.nodeVersion', 'Expected a stable exact version');
  }
  if (semver.validRange(baseline.development.nodeRange) === null) {
    add('development-node-range-invalid', 'development.nodeRange', 'Expected a valid range');
  } else if (!semver.satisfies(baseline.development.nodeVersion, baseline.development.nodeRange)) {
    add(
      'development-node-outside-range',
      'development.nodeVersion',
      'Pinned Node is outside its range',
    );
  }

  if (repository.nvmNodeVersion !== baseline.development.nodeVersion) {
    add('nvm-node-drift', '.nvmrc', 'Pinned Node does not match the baseline');
  }
  if (repository.runtimeNodeVersion !== baseline.development.nodeVersion) {
    add('runtime-node-drift', 'process.versions.node', 'Running Node does not match the baseline');
  }
  if (repository.packageManager !== baseline.development.packageManager) {
    add('package-manager-drift', 'package.json.packageManager', 'Package manager does not match');
  }
  if (repository.nodeRange !== baseline.development.nodeRange) {
    add('root-node-range-drift', 'package.json.engines.node', 'Node range does not match');
  }

  const allowedLicenses = new Set(baseline.allowedLicenses);
  const allPackages = { ...baseline.packages, ...baseline.verifierDependencies };
  for (const packageName of REQUIRED_PACKAGES) {
    if (baseline.packages[packageName] === undefined) {
      add('required-package-missing', `packages.${packageName}`, 'Required package is missing');
    }
  }

  for (const [packageName, metadata] of Object.entries(allPackages)) {
    const path = `packages.${packageName}`;
    if (!isStableExactVersion(metadata.version)) {
      add('package-version-not-exact', `${path}.version`, 'Expected a stable exact version');
    }
    if (semver.validRange(metadata.allowedRange) === null) {
      add('package-policy-range-invalid', `${path}.allowedRange`, 'Expected a valid range');
    } else if (!semver.satisfies(metadata.version, metadata.allowedRange)) {
      add('package-outside-policy', `${path}.version`, 'Version is outside its reviewed line');
    }
    if (!allowedLicenses.has(metadata.license)) {
      add('license-not-approved', `${path}.license`, 'License is not in the approved allowlist');
    }
    if (!metadata.source.startsWith('https://')) {
      add('package-source-invalid', `${path}.source`, 'Expected an HTTPS primary source');
    }
    const nodeEngine = metadata.engines?.node;
    if (nodeEngine !== undefined) {
      if (semver.validRange(nodeEngine) === null) {
        add('package-node-range-invalid', `${path}.engines.node`, 'Expected a valid range');
      } else if (!semver.satisfies(baseline.development.nodeVersion, nodeEngine)) {
        add('package-node-incompatible', `${path}.engines.node`, 'Pinned Node is not supported');
      }
    }
    for (const [peerName, peerRange] of Object.entries(metadata.peers ?? {})) {
      const peer = allPackages[peerName];
      if (peer === undefined) {
        add('required-peer-missing', `${path}.peers.${peerName}`, 'Selected peer is missing');
      } else if (!semver.satisfies(peer.version, peerRange)) {
        add(
          'peer-incompatible',
          `${path}.peers.${peerName}`,
          `${peer.version} does not satisfy ${peerRange}`,
        );
      }
    }
  }

  const react = baseline.packages.react?.version;
  const reactDom = baseline.packages['react-dom']?.version;
  if (react !== undefined && reactDom !== undefined && react !== reactDom) {
    add('react-version-mismatch', 'packages.react-dom.version', 'React and React DOM must match');
  }

  const nodeTypes = baseline.packages['@types/node']?.version;
  if (
    nodeTypes !== undefined &&
    isStableExactVersion(nodeTypes) &&
    isStableExactVersion(baseline.development.nodeVersion) &&
    semver.major(nodeTypes) !== semver.major(baseline.development.nodeVersion)
  ) {
    add(
      'node-types-major-mismatch',
      'packages.@types/node.version',
      'Node types must match Node major',
    );
  }

  const electron = baseline.packages.electron?.version;
  const expectedEmbeddedNode =
    electron === undefined ? undefined : ELECTRON_EMBEDDED_NODE_BY_VERSION[electron];
  const expectedElectronSource =
    electron === undefined ? undefined : `https://releases.electronjs.org/release/v${electron}`;
  if (
    electron === undefined ||
    baseline.electronRuntime.electronVersion !== electron ||
    baseline.electronRuntime.usesBundledNode !== true ||
    !isStableExactVersion(baseline.electronRuntime.embeddedNodeVersion) ||
    baseline.electronRuntime.embeddedNodeVersion !== expectedEmbeddedNode ||
    semver.satisfies(
      baseline.electronRuntime.embeddedNodeVersion,
      baseline.development.nodeRange,
    ) ||
    baseline.electronRuntime.rationale.trim() === '' ||
    baseline.electronRuntime.source !== expectedElectronSource
  ) {
    add(
      'electron-runtime-exception-invalid',
      'electronRuntime',
      'Expected a scoped, sourced bundled-Node exception for the selected Electron',
    );
  }

  const persistence = baseline.persistenceRuntime;
  if (
    persistence.driver !== 'node:sqlite' ||
    persistence.ownership !== 'main-process-only' ||
    !isStableExactVersion(persistence.developmentSqliteVersion) ||
    !isStableExactVersion(persistence.electronSqliteVersion) ||
    persistence.nativeAddon ||
    persistence.extensionLoading ||
    !persistence.fts5Required ||
    persistence.backupStrategy !== 'vacuum-into' ||
    !persistence.source.startsWith('https://nodejs.org/') ||
    persistence.rationale.trim() === ''
  ) {
    add(
      'persistence-runtime-invalid',
      'persistenceRuntime',
      'Expected the reviewed main-only built-in SQLite capability profile',
    );
  }

  const exactPackages = new Set<string>(REQUIRED_REPOSITORY_PACKAGES);
  const seenExactPackages = new Set<string>();
  for (const [manifestPath, expectedName] of REQUIRED_WORKSPACES) {
    const workspace = repository.manifests.find((entry) => entry.path === manifestPath);
    if (workspace === undefined) {
      add('required-workspace-missing', manifestPath, 'Required workspace manifest is missing');
    } else if (workspace.manifest.name !== expectedName) {
      add(
        'workspace-name-drift',
        `${manifestPath}.name`,
        `Expected workspace name ${expectedName}`,
      );
    }
    if (manifestPath === 'apps/desktop/package.json' && workspace !== undefined) {
      for (const [section, packageNames] of Object.entries(REQUIRED_DESKTOP_DEPENDENCIES)) {
        const dependencies =
          workspace.manifest[section as keyof typeof REQUIRED_DESKTOP_DEPENDENCIES];
        for (const packageName of packageNames) {
          if (dependencies?.[packageName] === undefined) {
            add(
              'workspace-package-missing',
              `${manifestPath}.${section}.${packageName}`,
              'Required package is missing from the desktop workspace',
            );
          }
        }
      }
    }
  }
  for (const repositoryManifest of repository.manifests) {
    if (repositoryManifest.manifest.engines?.node !== baseline.development.nodeRange) {
      add(
        'workspace-node-range-drift',
        `${repositoryManifest.path}.engines.node`,
        'Workspace Node range does not match',
      );
    }
    const seenDependencies = new Map<string, DependencyEntry['section']>();
    for (const { section, name: packageName, specifier } of dependencyEntries(
      repositoryManifest.manifest,
    )) {
      const previousSection = seenDependencies.get(packageName);
      if (previousSection !== undefined) {
        add(
          'workspace-dependency-duplicate',
          `${repositoryManifest.path}.${section}.${packageName}`,
          `Dependency is already declared in ${previousSection}`,
        );
      } else {
        seenDependencies.set(packageName, section);
      }
      const selected = allPackages[packageName];
      if (selected === undefined) continue;
      if (exactPackages.has(packageName)) {
        seenExactPackages.add(packageName);
      }
      if (specifier !== selected.version) {
        add(
          'workspace-exact-version-drift',
          `${repositoryManifest.path}.${section}.${packageName}`,
          `${specifier} does not equal ${selected.version}`,
        );
      }
    }
  }
  for (const packageName of exactPackages) {
    if (!seenExactPackages.has(packageName)) {
      add(
        'repository-exact-package-missing',
        `requiredRepositoryPackages.${packageName}`,
        'Exact shared tool is not declared by a workspace',
      );
    }
  }

  return errors.sort();
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

export function loadToolchainBaseline(root: string): ToolchainBaseline {
  return parseToolchainBaseline(
    readJson<unknown>(resolve(root, 'config/desktop-toolchain-baseline.json')),
  );
}

export function loadRepositoryState(root: string): RepositoryState {
  const rootManifest = readJson<PackageManifest>(resolve(root, 'package.json'));
  const manifests: RepositoryManifest[] = [{ path: 'package.json', manifest: rootManifest }];
  for (const workspaceRoot of ['apps', 'libs', 'packages']) {
    const directory = resolve(root, workspaceRoot);
    if (!existsSync(directory)) continue;
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const manifestPath = resolve(directory, entry.name, 'package.json');
      if (!existsSync(manifestPath)) continue;
      manifests.push({
        path: relative(root, manifestPath),
        manifest: readJson<PackageManifest>(manifestPath),
      });
    }
  }
  return {
    runtimeNodeVersion: process.versions.node,
    nvmNodeVersion: readFileSync(resolve(root, '.nvmrc'), 'utf8').trim(),
    packageManager: rootManifest.packageManager ?? '',
    nodeRange: rootManifest.engines?.node ?? '',
    manifests,
  };
}

export function verifyRepository(root: string): string[] {
  return validateToolchainBaseline(loadToolchainBaseline(root), loadRepositoryState(root));
}

const scriptPath = fileURLToPath(import.meta.url);
const invokedPath = process.argv[1] === undefined ? '' : resolve(process.argv[1]);
if (invokedPath === scriptPath || pathToFileURL(invokedPath).href === import.meta.url) {
  const root = resolve(dirname(scriptPath), '..');
  try {
    const errors = verifyRepository(root);
    if (errors.length > 0) {
      console.error(errors.join('\n'));
      process.exitCode = 1;
    } else {
      console.log('Desktop toolchain baseline is compatible and repository declarations match.');
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'baseline-shape-invalid unknown error');
    process.exitCode = 1;
  }
}
