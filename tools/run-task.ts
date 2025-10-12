import { spawn } from 'node:child_process';
import process from 'node:process';

const [, , task, ...taskArgs] = process.argv;

if (!task) {
  console.error('No Turbo task provided.');
  process.exit(1);
}

const env = { ...process.env } as NodeJS.ProcessEnv;

const ensureEnv = (key: string, value: string) => {
  if (env[key] === undefined) {
    env[key] = value;
  }
};

switch (task) {
  case 'dev': {
    ensureEnv('LOG_LEVEL', 'TRACE');
    break;
  }
  case 'build': {
    ensureEnv('LOG_LEVEL', 'INFO');
    break;
  }
  default: {
    break;
  }
}

const child = spawn('pnpm', ['turbo', 'run', task, ...taskArgs], {
  stdio: 'inherit',
  env,
  shell: process.platform === 'win32',
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }

  process.exit(code ?? 0);
});

child.on('error', (error) => {
  console.error(`Failed to start Turbo task ${task}`, error);
  process.exit(1);
});
