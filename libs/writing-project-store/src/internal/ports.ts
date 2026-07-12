import type { DatabaseSync } from 'node:sqlite';

export interface ProjectFileSystem {
  exists(path: string): boolean;
  makeDirectory(path: string): void;
  readUtf8(path: string): string;
  writeUtf8Exclusive(path: string, content: string): void;
  rename(source: string, target: string): void;
  remove(path: string): void;
  syncFile(path: string): void;
  syncDirectory(path: string): void;
}

export interface ProjectDatabaseFactory {
  open(path: string): DatabaseSync;
}

export interface ProjectStoreDependencies {
  readonly fileSystem: ProjectFileSystem;
  readonly databases: ProjectDatabaseFactory;
}
