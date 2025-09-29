import path from 'node:path';
import { builtinModules, createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import commonjs from '@rollup/plugin-commonjs';
import nodeResolve from '@rollup/plugin-node-resolve';
import typescript from '@rollup/plugin-typescript';
import dts from 'rollup-plugin-dts';

const packageDir = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const packageJson = require('./package.json');

const dependencyIds = new Set([
  ...Object.keys(packageJson.dependencies ?? {}),
  ...Object.keys(packageJson.peerDependencies ?? {}),
]);

const isBuiltin = new Set([
  ...builtinModules,
  ...builtinModules.map((moduleId) => `node:${moduleId}`),
]);

const markExternal = (id) => {
  if (isBuiltin.has(id)) {
    return true;
  }

  if (id.startsWith('node:')) {
    return true;
  }

  if (dependencyIds.has(id)) {
    return true;
  }

  for (const dep of dependencyIds) {
    if (id.startsWith(`${dep}/`)) {
      return true;
    }
  }

  return false;
};

const inputEntries = {
  index: path.join(packageDir, 'src/index.ts'),
  server: path.join(packageDir, 'src/server.ts'),
};

const jsConfig = {
  input: inputEntries,
  output: {
    dir: path.join(packageDir, 'dist'),
    format: 'esm',
    sourcemap: true,
    entryFileNames: '[name].js',
    chunkFileNames: '[name].js',
    preserveModules: true,
    preserveModulesRoot: path.join(packageDir, 'src'),
  },
  external: markExternal,
  plugins: [
    nodeResolve({ preferBuiltins: true }),
    commonjs(),
    typescript({
      tsconfig: path.join(packageDir, 'tsconfig.json'),
      compilerOptions: {
        declaration: false,
        declarationMap: false,
        composite: false,
      },
    }),
  ],
};

const dtsConfig = {
  input: inputEntries,
  output: {
    dir: path.join(packageDir, 'dist'),
    format: 'esm',
    entryFileNames: '[name].d.ts',
  },
  plugins: [
    dts({
      tsconfig: path.join(packageDir, 'tsconfig.json'),
    }),
  ],
};

export default [jsConfig, dtsConfig];
