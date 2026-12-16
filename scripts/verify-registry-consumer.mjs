import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixtureSource = path.join(repositoryRoot, 'tests/Fixtures/registry-consumer');
const registryPath = path.join(repositoryRoot, 'public/r/data-table.json');
const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'inertia-datatables-registry-'));
const consumerDirectory = path.join(temporaryDirectory, 'consumer');

function runNpm(args, cwd) {
  const npmExecPath = process.env.npm_execpath;
  assert.ok(npmExecPath, 'Run this verifier through npm so the npm CLI path is available');
  const result = spawnSync(process.execPath, [npmExecPath, ...args], {
    cwd,
    encoding: 'utf8',
    stdio: 'inherit',
  });

  if (result.status !== 0) {
    throw new Error(`npm ${args.join(' ')} failed with status ${result.status}`);
  }
}

try {
  const registry = JSON.parse(await readFile(registryPath, 'utf8'));
  assert.equal(registry.name, 'data-table', 'the generated registry item should be data-table');
  await cp(fixtureSource, consumerDirectory, { recursive: true });

  runNpm(
    ['exec', '--', 'shadcn', 'add', registryPath, '--cwd', consumerDirectory, '--yes', '--overwrite'],
    repositoryRoot,
  );
  runNpm(['install', '--no-audit', '--no-fund'], consumerDirectory);
  runNpm(['run', 'typecheck'], consumerDirectory);
  runNpm(['run', 'build'], consumerDirectory);
} finally {
  await rm(temporaryDirectory, { recursive: true, force: true });
}
