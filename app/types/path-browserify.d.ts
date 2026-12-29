declare module 'path-browserify' {
  import type * as NodePath from 'node:path';

  const path: typeof NodePath;
  export = path;
}
