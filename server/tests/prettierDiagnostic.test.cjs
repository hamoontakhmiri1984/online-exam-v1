const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { dirname, resolve } = require('node:path');
const test = require('node:test');

test('temporary Prettier diagnostic for attemptFinalize', () => {
  const cwd = resolve(__dirname, '..');
  const path = 'src/lib/attemptFinalize.ts';
  const prettierBin = resolve(
    dirname(require.resolve('prettier')),
    'bin/prettier.cjs',
  );
  const source = readFileSync(resolve(cwd, path), 'utf8');
  const result = spawnSync(
    process.execPath,
    [prettierBin, path],
    { cwd, encoding: 'utf8' },
  );

  assert.equal(result.status, 0, result.stderr);
  if (source !== result.stdout) {
    console.log('PRETTIER_DIAGNOSTIC_BEGIN');
    console.log(result.stdout);
    console.log('PRETTIER_DIAGNOSTIC_END');
  }
});
