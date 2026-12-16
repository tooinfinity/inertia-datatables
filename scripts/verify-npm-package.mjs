import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixtureSource = path.join(repositoryRoot, 'tests/Fixtures/npm-consumer');
const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'inertia-datatables-npm-'));

function run(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    stdio: 'inherit',
  });

  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed with status ${result.status}`);
  }

  return result;
}

try {
  const packDirectory = path.join(temporaryDirectory, 'pack');
  const consumerDirectory = path.join(temporaryDirectory, 'consumer');
  await cp(fixtureSource, consumerDirectory, { recursive: true });
  await mkdir(packDirectory, { recursive: true });

  const pack = spawnSync(
    'npm',
    ['pack', '--workspace=@tooinfinity/inertia-datatables-react', '--pack-destination', packDirectory, '--json'],
    { cwd: repositoryRoot, encoding: 'utf8' }
  );

  if (pack.status !== 0) {
    process.stderr.write(pack.stderr);
    throw new Error(`npm pack failed with status ${pack.status}`);
  }

  const [archive] = JSON.parse(pack.stdout);
  assert.ok(archive, 'npm pack should return package metadata');
  assert.ok(archive.files.some(({ path: filePath }) => filePath === 'dist/index.js'));
  assert.ok(archive.files.some(({ path: filePath }) => filePath.endsWith('/index.d.ts')));
  assert.ok(
    archive.files.every(({ path: filePath }) => filePath === 'package.json' || filePath.startsWith('dist/')),
    'the package should contain only metadata and built distribution files'
  );

  const tarballPath = path.join(packDirectory, archive.filename);
  const bundle = await readFile(path.join(repositoryRoot, 'packages/react/dist/index.js'), 'utf8');

  for (const peer of ['react', 'react/jsx-runtime', '@inertiajs/react', '@tanstack/react-table']) {
    assert.ok(bundle.includes(`from "${peer}"`), `${peer} should remain external`);
  }

  for (const bundledRuntime of ['react.transitional.element', 'react.react-server', 'jsxDEV']) {
    assert.ok(!bundle.includes(bundledRuntime), `${bundledRuntime} should not be bundled`);
  }

  const consumerPackage = path.join(consumerDirectory, 'package.json');
  const packageJson = JSON.parse(await readFile(consumerPackage, 'utf8'));
  packageJson.devDependencies ??= {};
  packageJson.devDependencies['@tooinfinity/inertia-datatables-react'] = `file:${tarballPath}`;
  await writeFile(consumerPackage, `${JSON.stringify(packageJson, null, 2)}\n`);

  run('npm', ['install', '--no-audit', '--no-fund'], consumerDirectory);
  run('npm', ['run', 'typecheck'], consumerDirectory);
  run('npm', ['run', 'build'], consumerDirectory);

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
