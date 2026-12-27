import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const exampleDir = fileURLToPath(new URL('./', import.meta.url));
const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const cliPath = join(repoRoot, 'dist', 'cli.cjs');
const tempRoot = await mkdtemp(join(tmpdir(), 'mcp-compat-required-property-'));
const bundlePath = join(tempRoot, 'hello');
const snapshotPath = join(tempRoot, 'baseline.json');
const schema = "inputSchema: { type: 'object', properties: {} }";

function setSchema(required) {
  const property = "properties: { name: { type: 'string' } }";
  const updated = schema.replace(
    'properties: {}',
    required ? `${property}, required: ['name']` : property
  );
  return writeFile(join(bundlePath, 'server.cjs'),
    originalServer.replace(schema, updated));
}

function run(label, args, expectedExit) {
  const result = spawnSync(process.execPath, [cliPath, 'check', bundlePath,
    '--run', '--require-tool', 'hello', '--json', ...args], {
    cwd: repoRoot, encoding: 'utf8', timeout: 15000
  });
  if (result.error) throw result.error;
  if (result.status === null) throw new Error(`${label} stopped by ${result.signal}.`);

  const report = JSON.parse(result.stdout);
  const diagnostic = report.checks.find(check => check.status === 'fail')?.message;
  console.log(`${label}: exit ${result.status} (expected ${expectedExit})`);
  if (diagnostic) console.log(`  ${diagnostic}`);
  else if (result.status === 0) console.log(`  ${report.tools.length} tool discovered.`);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== expectedExit) throw new Error(`${label} returned an unexpected exit code.`);
}

let originalServer;
try {
  await mkdir(bundlePath, { recursive: true });
  await cp(join(exampleDir, 'manifest.json'), join(bundlePath, 'manifest.json'));
  await cp(join(exampleDir, 'server.cjs'), join(bundlePath, 'server.cjs'));
  originalServer = await readFile(join(bundlePath, 'server.cjs'), 'utf8');
  if (!originalServer.includes(schema)) throw new Error('The hello example schema has changed.');

  run('Initial snapshot', ['--snapshot', snapshotPath], 0);
  console.log('Baseline snapshot:');
  console.log((await readFile(snapshotPath, 'utf8')).trimEnd());

  await setSchema(true);
  run('Required property', ['--baseline', snapshotPath], 1);

  await setSchema(false);
  run('Optional property', ['--baseline', snapshotPath], 0);
} finally {
  await rm(tempRoot, { recursive: true, force: true });
}
