import * as nodePath from 'path-browserify';
import { WORK_DIR } from '~/utils/constants';

interface WatchEvent {
  type: 'add_dir' | 'remove_dir' | 'add_file' | 'change' | 'remove_file' | 'update_directory';
  path: string;
  buffer?: Uint8Array;
}

type WatchCallback = (events: WatchEvent[][]) => void;

const encoder = new TextEncoder();

const SANDBOX_NOTICE =
  'Shell execution and live preview require the WebContainer sandbox (desktop Chrome/Edge with cross-origin isolation). ' +
  'Your files are still created, saved to Firestore, and available in the code view and ZIP export.\n';

/**
 * Lightweight in-memory WebContainer-compatible filesystem used when the browser cannot boot
 * WebContainers (Android/mobile browsers or hosts without COOP/COEP isolation).
 *
 * It emits the same path-watcher events as WebContainer so the editor, file tree, artifact
 * actions and Firestore file sync keep working — without executing generated code on the server
 * or pretending that shell commands / dev servers ran.
 */
export class VirtualContainer {
  readonly workdir = WORK_DIR;

  #files = new Map<string, Uint8Array>();
  #dirs = new Set<string>(['/', '/home', WORK_DIR]);
  #watchers: WatchCallback[] = [];

  internal = {
    watchPaths: (_options: unknown, callback: WatchCallback) => {
      this.#watchers.push(callback);

      return {
        close: () => {
          this.#watchers = this.#watchers.filter((watcher) => watcher !== callback);
        },
      };
    },
  };

  on = (_event: string, _listener: (...args: unknown[]) => void) => ({ off: () => undefined });
  off = () => undefined;

  #emit(...events: WatchEvent[]) {
    if (events.length === 0) {
      return;
    }

    for (const watcher of this.#watchers) {
      watcher([events]);
    }
  }

  #ensureDirs(dir: string) {
    const parts = dir.split('/').filter(Boolean);
    let current = '';

    for (const part of parts) {
      const next = `${current}/${part}`;

      if (!this.#dirs.has(next)) {
        this.#dirs.add(next);
        this.#emit({ type: 'add_dir', path: `${next}/` });
      }

      current = next;
    }
  }

  fs = {
    mkdir: async (dir: string, _options?: { recursive?: boolean }) => {
      this.#ensureDirs(dir);
    },

    writeFile: async (filePath: string, content: string | Uint8Array) => {
      const buffer = typeof content === 'string' ? encoder.encode(content) : new Uint8Array(content);
      const existed = this.#files.has(filePath);

      this.#ensureDirs(nodePath.posix.dirname(filePath));
      this.#files.set(filePath, buffer);
      this.#emit({ type: existed ? 'change' : 'add_file', path: filePath, buffer });
    },

    readFile: async (filePath: string, encoding?: string) => {
      const buffer = this.#files.get(filePath);

      if (!buffer) {
        throw new Error(`ENOENT: no such file: ${filePath}`);
      }

      return encoding === 'utf-8' || encoding === 'utf8' ? new TextDecoder().decode(buffer) : buffer;
    },

    readdir: async (dir: string) => {
      if (!this.#dirs.has(dir)) {
        throw new Error(`ENOENT: no such directory: ${dir}`);
      }

      const prefix = dir.endsWith('/') ? dir : `${dir}/`;
      const entries = new Set<string>();

      for (const child of this.#dirs) {
        if (child.startsWith(prefix)) {
          const rest = child.slice(prefix.length);

          if (rest && !rest.includes('/')) {
            entries.add(rest);
          }
        }
      }

      for (const filePath of this.#files.keys()) {
        if (filePath.startsWith(prefix)) {
          const rest = filePath.slice(prefix.length);

          if (rest && !rest.includes('/')) {
            entries.add(rest);
          }
        }
      }

      return [...entries].sort();
    },

    rm: async (target: string, _options?: { force?: boolean; recursive?: boolean }) => {
      if (this.#files.has(target)) {
        this.#files.delete(target);
        this.#emit({ type: 'remove_file', path: target });

        return;
      }

      const dirPrefix = target.endsWith('/') ? target : `${target}/`;

      for (const filePath of [...this.#files.keys()]) {
        if (filePath === target || filePath.startsWith(dirPrefix)) {
          this.#files.delete(filePath);
          this.#emit({ type: 'remove_file', path: filePath });
        }
      }

      for (const dir of [...this.#dirs]) {
        if (dir === target || dir.startsWith(dirPrefix)) {
          this.#dirs.delete(dir);
          this.#emit({ type: 'remove_dir', path: dir });
        }
      }
    },

    rename: async (from: string, to: string) => {
      const buffer = this.#files.get(from);

      if (!buffer) {
        throw new Error(`ENOENT: no such file: ${from}`);
      }

      this.#ensureDirs(nodePath.posix.dirname(to));
      this.#files.delete(from);
      this.#files.set(to, buffer);
      this.#emit({ type: 'remove_file', path: from }, { type: 'add_file', path: to, buffer });
    },
  };

  spawn = async () => {
    const output = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(SANDBOX_NOTICE));
        controller.close();
      },
    });

    return {
      output,
      exit: Promise.resolve({ exitCode: 0 }),
      kill: () => undefined,
      input: new WritableStream(),
    };
  };
}
