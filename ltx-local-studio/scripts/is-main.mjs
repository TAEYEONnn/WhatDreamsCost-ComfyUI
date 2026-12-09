import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// R15: Node sets import.meta.url from the real path, while argv[1] keeps a junction or symlink path.
export function isMain(metaUrl) {
  try {
    return Boolean(process.argv[1]) && pathToFileURL(realpathSync(process.argv[1])).href === metaUrl;
  } catch {
    return false;
  }
}
