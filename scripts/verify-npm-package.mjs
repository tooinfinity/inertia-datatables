import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixtureSource = path.join(repositoryRoot, 'tests/Fixtures/npm-consumer');
const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'laravel-datatable-npm-'));

function run(args, cwd) {
  const result = spawnSync(process.execPath, [process.env.npm_execpath, ...args], {
    cwd,
    encoding: 'utf8',
    stdio: 'inherit',
  });

  if (result.status !== 0) {
    throw new Error(`npm ${args.join(' ')} failed with status ${result.status}`);
  }

  return result;
}

try {
  const packDirectory = path.join(temporaryDirectory, 'pack');
  const consumerDirectory = path.join(temporaryDirectory, 'consumer');
  await cp(fixtureSource, consumerDirectory, { recursive: true });
  await mkdir(packDirectory, { recursive: true });

  const pack = spawnSync(
    process.execPath,
    [process.env.npm_execpath, 'pack', '--workspace=@tooinfinity/laravel-datatable-react', '--pack-destination', packDirectory, '--json'],
    { cwd: repositoryRoot, encoding: 'utf8' }
  );

  if (pack.status !== 0) {
    process.stderr.write(pack.stderr);
    throw new Error(`npm pack failed with status ${pack.status}`);
  }

  const packJsonStart = pack.stdout.lastIndexOf('\n[');
  const packOutput = packJsonStart === -1 ? pack.stdout : pack.stdout.slice(packJsonStart + 1);
  const [archive] = JSON.parse(packOutput);
  assert.ok(archive, 'npm pack should return package metadata');
  assert.equal(archive.name, '@tooinfinity/laravel-datatable-react');
  assert.ok(archive.files.some(({ path: filePath }) => filePath === 'dist/index.js'));
  assert.ok(archive.files.some(({ path: filePath }) => filePath.endsWith('/index.d.ts')));
  assert.ok(archive.files.some(({ path: filePath }) => filePath === 'LICENSE.md'));
  assert.ok(
    archive.files.every(({ path: filePath }) => filePath === 'package.json' || filePath === 'LICENSE.md' || filePath.startsWith('dist/')),
    'the package should contain only metadata, the license, and built distribution files'
  );

  const tarballPath = path.join(packDirectory, archive.filename);
  const bundle = await readFile(path.join(repositoryRoot, 'packages/react/dist/index.js'), 'utf8');

  for (const peer of ['react', 'react/jsx-runtime', '@inertiajs/react', '@tanstack/react-table', '@radix-ui/react-dropdown-menu']) {
    assert.ok(bundle.includes(`from "${peer}"`), `${peer} should remain external`);
  }

  for (const bundledRuntime of ['react.transitional.element', 'react.react-server', 'jsxDEV']) {
    assert.ok(!bundle.includes(bundledRuntime), `${bundledRuntime} should not be bundled`);
  }

  const consumerPackage = path.join(consumerDirectory, 'package.json');
  const packageJson = JSON.parse(await readFile(consumerPackage, 'utf8'));
  packageJson.devDependencies ??= {};
  packageJson.devDependencies['@tooinfinity/laravel-datatable-react'] = `file:${tarballPath}`;
  await writeFile(consumerPackage, `${JSON.stringify(packageJson, null, 2)}\n`);

  run(['install', '--no-audit', '--no-fund'], consumerDirectory);
  run(['run', 'typecheck'], consumerDirectory);
  run(['run', 'build'], consumerDirectory);

  const cssFiles = await readdir(path.join(consumerDirectory, 'dist', 'assets'));
  const css = (await Promise.all(
    cssFiles
      .filter((filePath) => filePath.endsWith('.css'))
      .map((filePath) => readFile(path.join(consumerDirectory, 'dist', 'assets', filePath), 'utf8'))
  )).join('\n');

  assert.match(css, /\.flex(?:\s|\{)/, 'Tailwind should generate the package flex utility');
  assert.match(css, /\.rounded-md(?:\s|\{)/, 'Tailwind should generate the package rounded-md utility');
} finally {
  await rm(temporaryDirectory, { recursive: true, force: true });
}
