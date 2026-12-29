const { spawnSync } = require('node:child_process');
const test = require('node:test');

test('temporary Prettier output for attemptFinalize', () => {
  const result = spawnSync('prettier', ['src/lib/attemptFinalize.ts'], {
    encoding: 'utf8',
  });
  if (result.stdout) {
    console.log('PRETTIER_DIAGNOSTIC_BEGIN');
    console.log(result.stdout);
    console.log('PRETTIER_DIAGNOSTIC_END');
  }
});
