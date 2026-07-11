import { readdir, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export interface PackagedApplication {
  readonly application: string;
  readonly executable: string;
}

export interface FindPackagedApplicationOptions {
  readonly missingHelp: string;
  readonly profileName: string;
  readonly root: string;
}

async function findApplications(directory: string): Promise<string[]> {
  const applications: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (!entry.isDirectory()) continue;
    if (entry.name.endsWith('.app')) applications.push(path);
    else applications.push(...(await findApplications(path)));
  }
  return applications;
}

export async function findPackagedApplication({
  missingHelp,
  profileName,
  root,
}: FindPackagedApplicationOptions): Promise<PackagedApplication> {
  if (process.platform !== 'darwin') {
    throw new Error(`The WritersBlock ${profileName} verifier is currently macOS-only.`);
  }

  let applications: string[];
  try {
    applications = await findApplications(root);
  } catch {
    throw new Error(missingHelp);
  }
  if (applications.length !== 1) {
    throw new Error(`Expected one ${profileName} WritersBlock.app, found ${applications.length}.`);
  }

  const application = applications[0];
  if (application === undefined || !application.endsWith('/WritersBlock.app')) {
    throw new Error(`The ${profileName} package is not the expected WritersBlock.app.`);
  }
  const executable = resolve(application, 'Contents/MacOS/WritersBlock');
  if (!executable.startsWith(resolve(root) + '/') || !(await stat(executable)).isFile()) {
    throw new Error(`The ${profileName} executable is missing or outside its package profile.`);
  }
  return { application, executable };
}
