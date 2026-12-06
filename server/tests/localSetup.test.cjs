const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');

function createProject(existingServerEnv) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'exam-setup-'));
  for (const dir of ['scripts', 'server', 'client'])
    fs.mkdirSync(path.join(root, dir));
  for (const file of [
    'scripts/setup-local.cjs',
    'server/.env.example',
    'client/.env.example',
  ]) {
    fs.copyFileSync(
      path.resolve(__dirname, '../..', file),
      path.join(root, file),
    );
  }
  if (existingServerEnv) {
    fs.writeFileSync(
      path.join(root, 'server/.env'),
      existingServerEnv,
      { mode: 0o600 },
    );
  }
  return root;
}

function readServerEnv(root) {
  const source = fs.readFileSync(path.join(root, 'server/.env'), 'utf8');
  return Object.fromEntries(
    source
      .split(/\r?\n/)
      .filter((line) => /^[A-Z_][A-Z0-9_]*=/.test(line))
      .map((line) => {
        const separator = line.indexOf('=');
        return [line.slice(0, separator), line.slice(separator + 1)];
      }),
  );
}

function runSetup(root) {
  return spawnSync(
    process.execPath,
    [path.join(root, 'scripts/setup-local.cjs')],
    { encoding: 'utf8' },
  );
}

test(
  'fresh local setup generates unique private credentials and bounded runtime defaults',
  (t) => {
      const root = createProject();
      t.after(() => fs.rmSync(root, { recursive: true, force: true }));

      const first = runSetup(root);
      assert.equal(first.status, 0, first.stderr);
      const env = fs.readFileSync(path.join(root, '.env'), 'utf8');
      const server = fs.readFileSync(path.join(root, 'server/.env'), 'utf8');
      const values = Object.fromEntries(
        env
          .trim()
          .split('\n')
          .map((line) => line.split('=')),
      );
      for (const key of [
        'POSTGRES_PASSWORD',
        'REDIS_PASSWORD',
        'MINIO_ROOT_PASSWORD',
      ]) {
        assert.match(values[key], /^[a-f0-9]{64}$/);
        assert.ok(server.includes(values[key]));
        assert.ok(!first.stdout.includes(values[key]));
      }
      assert.equal(
        new Set([
          values.POSTGRES_PASSWORD,
          values.REDIS_PASSWORD,
          values.MINIO_ROOT_PASSWORD,
        ]).size,
        3,
      );

      const serverValues = readServerEnv(root);
      const databaseUrl = new URL(serverValues.DATABASE_URL);
      assert.equal(databaseUrl.searchParams.get('schema'), 'public');
      assert.equal(databaseUrl.searchParams.get('connection_limit'), '10');
      assert.equal(databaseUrl.searchParams.get('pool_timeout'), '10');
      assert.equal(serverValues.UV_THREADPOOL_SIZE, '8');

      assert.equal(fs.statSync(path.join(root, '.env')).mode & 0o777, 0o600);
      assert.equal(
        fs.statSync(path.join(root, 'server/.env')).mode & 0o777,
        0o600,
      );
      assert.equal(runSetup(root).status, 0);
      assert.equal(fs.readFileSync(path.join(root, '.env'), 'utf8'), env);
      assert.equal(
        fs.readFileSync(path.join(root, 'server/.env'), 'utf8'),
        server,
      );
      fs.appendFileSync(
        path.join(root, 'server/.env'),
        '\nNODE_ENV=production\n',
      );
      assert.notEqual(runSetup(root).status, 0);
      assert.equal(fs.readFileSync(path.join(root, '.env'), 'utf8'), env);
  },
);

test(
  'local setup preserves explicit pool and worker values and fills missing pool options',
  (t) => {
  const existingServerEnv = [
    'NODE_ENV=development',
    'DATABASE_URL=postgresql://examuser:exam-pass@127.0.0.1:5432/examdb?schema=public&connection_limit=6',
    'REDIS_URL=redis://:redis-pass@127.0.0.1:6379/0',
    'UV_THREADPOOL_SIZE=12',
    'S3_ACCESS_KEY_ID=examstorage',
    'S3_SECRET_ACCESS_KEY=storage-pass',
    'S3_BUCKET=exam-platform-uploads',
    `JWT_ACCESS_SECRET=${'a'.repeat(40)}`,
    `JWT_REFRESH_SECRET=${'b'.repeat(40)}`,
  ].join('\n') + '\n';
  const root = createProject(existingServerEnv);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const result = runSetup(root);
  assert.equal(result.status, 0, result.stderr);
  const serverValues = readServerEnv(root);
  const databaseUrl = new URL(serverValues.DATABASE_URL);

  assert.equal(databaseUrl.searchParams.get('connection_limit'), '6');
  assert.equal(databaseUrl.searchParams.get('pool_timeout'), '10');
  assert.equal(serverValues.UV_THREADPOOL_SIZE, '12');
  },
);
