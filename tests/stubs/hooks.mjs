// TEMPORARY test-only loader: redirects missing src/sim/{units,combat,ai}.js to stubs in this folder.
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, dirname } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

export async function resolve(specifier, context, next) {
  if (context.parentURL && /\/src\/sim\/[^/]+$/.test(context.parentURL) && /^\.\/(units|combat|ai)\.js$/.test(specifier)) {
    const real = fileURLToPath(new URL(specifier, context.parentURL));
    if (!existsSync(real)) {
      const stub = join(here, specifier.slice(2).replace('.js', '.mjs'));
      return { url: pathToFileURL(stub).href, shortCircuit: true, format: 'module' };
    }
  }
  return next(specifier, context);
}
