export function sanitizedLaunchEnvironment(): Record<string, string> {
  const environment = Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  );
  for (const key of [
    'ELECTRON_RENDERER_URL',
    'ELECTRON_RUN_AS_NODE',
    'NODE_OPTIONS',
    'NODE_EXTRA_CA_CERTS',
    'PWDEBUG',
  ]) {
    delete environment[key];
  }
  return environment;
}
