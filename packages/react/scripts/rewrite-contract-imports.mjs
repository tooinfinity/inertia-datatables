import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const declarationRoot = path.join(packageRoot, 'dist', 'types');
const alias = "'@/components/data-table/contracts'";
const relativeContract = "'../../../core/src/contracts'";

async function rewriteDeclarations(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      await rewriteDeclarations(entryPath);
      continue;
    }

    if (!entry.name.endsWith('.d.ts')) {
      continue;
    }

    const contents = await readFile(entryPath, 'utf8');
    const updated = contents.replaceAll(alias, relativeContract);

    if (updated.includes('@/')) {
      throw new Error(`Unresolved source alias in declaration: ${entryPath}`);
    }

    if (updated !== contents) {
      await writeFile(entryPath, updated);
    }
  }
}

await rewriteDeclarations(declarationRoot);
