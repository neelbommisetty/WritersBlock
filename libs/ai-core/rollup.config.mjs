import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { builtinModules } from 'node:module';

import commonjs from '@rollup/plugin-commonjs';
import nodeResolve from '@rollup/plugin-node-resolve';
import typescript from '@rollup/plugin-typescript';
import copy from 'rollup-plugin-copy';
import dts from 'rollup-plugin-dts';

const packageDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(packageDir, '..', '..');

const external = (id) => {
  if (builtinModules.includes(id)) {
    return true;
  }

  if (id.startsWith('node:')) {
    return true;
  }

  return false;
};

const jsConfig = {
  input: path.join(packageDir, 'src/index.ts'),
  output: {
    dir: path.join(packageDir, 'dist'),
    format: 'esm',
    sourcemap: true,
    entryFileNames: '[name].js',
    chunkFileNames: '[name].js',
  },
  external,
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
    copy({
      targets: [
        {
          src: path.join(rootDir, 'data/presets/*.json'),
          dest: path.join(packageDir, 'dist/presets'),
        },
      ],
      hook: 'writeBundle',
    }),
  ],
};

const dtsConfig = {
  input: path.join(packageDir, 'src/index.ts'),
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
