import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

// Lets `node --test` resolve Vite-style extensionless relative imports (e.g. `./analyze` -> `./analyze.ts`).
registerHooks({
  resolve(specifier, context, nextResolve) {
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && !path.extname(specifier) && context.parentURL) {
      const baseDir = path.dirname(fileURLToPath(context.parentURL));
      const tsPath = path.resolve(baseDir, `${specifier}.ts`);
      if (existsSync(tsPath)) {
        return { url: pathToFileURL(tsPath).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});
