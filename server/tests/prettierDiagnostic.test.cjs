const { spawnSync } = require('node:child_process');
const { dirname, resolve } = require('node:path');
const { readFileSync } = require('node:fs');
const test = require('node:test');

test('temporary Prettier output for attemptFinalize', () => {
  const cwd = resolve(__dirname, '..');
  const file = 'src/lib/attemptFinalize.ts';
  const prettierBin = resolve(
    dirname(require.resolve('prettier')),
    'bin/prettier.cjs',
  );
  const sourcePath = resolve(cwd, file);
  const source = readFileSync(sourcePath, 'utf8');
  const result = spawnSync(
    process.execPath,
    [prettierBin, file],
    { cwd, encoding: 'utf8' },
  );

  if (source !== result.stdout) {
    console.log('PRETTIER_DIAGNOSTIC_BEGIN');
    console.log(result.stdout);
    console.log('PRETTIER_DIAGNOSTIC_END');
  }
});
