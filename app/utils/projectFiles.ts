const IGNORED_PATH_PREFIXES = ['node_modules/', '.git/', '.next/', '.cache/', 'dist/', 'build/', '.turbo/', '.vite/'];

export const MAX_PROJECT_FILES = 2000;
export const MAX_PROJECT_FILE_BYTES = 900_000;
export const MAX_PROJECT_TOTAL_BYTES = 8_000_000;

/** Paths that must never be persisted, synced, or exported (dependencies, build caches, secrets). */
export function isIgnoredProjectPath(path: string): boolean {
  if (!path || path.startsWith('/') || path.includes('\0') || path.includes('\\')) {
    return true;
  }

  if (path.split('/').some((segment) => segment === '..' || segment === '.')) {
    return true;
  }

  if (IGNORED_PATH_PREFIXES.some((prefix) => path === prefix.replace(/\/$/, '') || path.startsWith(prefix))) {
    return true;
  }

  const base = path.split('/').pop() || '';

  if (
    base === '.env' ||
    base.startsWith('.env.') ||
    base === 'pnpm-lock.yaml' ||
    base === 'package-lock.json' ||
    base === 'yarn.lock'
  ) {
    return true;
  }

  return false;
}

export function relativeProjectPath(fullPath: string, workDir: string): string {
  return fullPath.startsWith(`${workDir}/`) ? fullPath.slice(workDir.length + 1) : fullPath.replace(/^\.\//, '');
}
