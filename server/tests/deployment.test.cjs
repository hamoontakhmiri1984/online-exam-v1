const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

// Staging builds concurrent indexes before applying Prisma migrations.
const stagingScript = fs.readFileSync(
  path.resolve(__dirname, '../../deploy/staging.sh'),
  'utf8',
);
const prepareIndexPosition = stagingScript.indexOf(
  'prepare-concurrency-indexes.cjs',
);
const migratePosition = stagingScript.indexOf('prisma migrate deploy');
assert.ok(
  prepareIndexPosition >= 0,
  'staging must prebuild concurrent indexes',
);
assert.ok(
  migratePosition > prepareIndexPosition,
  'index prebuild must run before Prisma migrations',
);
// Nginx and the mounted TLS pair must be valid before any database migration.
const nginxConfigCheckPosition = stagingScript.indexOf('--entrypoint nginx');
assert.ok(
  nginxConfigCheckPosition >= 0 &&
    nginxConfigCheckPosition < prepareIndexPosition,
  'the nginx config and mounted TLS pair must be checked before migrations',
);

const sha = 'a'.repeat(40);
const apiImage = `ghcr.io/owner/exam-api@sha256:${'a'.repeat(64)}`;
const webImage = `ghcr.io/owner/exam-web@sha256:${'b'.repeat(64)}`;

for (const scenario of [
  'success',
  'migration-failure',
  'nginx-config-failure',
  'api-health-failure',
  'web-health-failure',
  'digest-mismatch',
  'split-success',
]) {
  test(`staging deployment: ${scenario}`, () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'exam-deploy-'));
    const tlsDir = path.join(dir, 'tls');
    fs.mkdirSync(tlsDir);
    fs.writeFileSync(path.join(tlsDir, 'fullchain.pem'), 'test-cert');
    fs.writeFileSync(path.join(tlsDir, 'privkey.pem'), 'test-key');

    const initialNames =
      scenario === 'web-health-failure' || scenario === 'split-success'
        ? ['online-exam-staging-api', 'online-exam-staging-web']
        : ['online-exam-staging'];
    fs.writeFileSync(path.join(dir, 'server.env'), 'NODE_ENV=development\n');
    fs.writeFileSync(
      path.join(dir, 'state.json'),
      JSON.stringify(initialNames),
    );
    fs.writeFileSync(path.join(dir, 'sleep'), '#!/bin/sh\nexit 0\n', {
      mode: 0o755,
    });
    fs.writeFileSync(
      path.join(dir, 'docker'),
      `#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
const dir = process.env.TEST_DEPLOY_DIR;
const stateFile = path.join(dir, 'state.json');
let names = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
fs.appendFileSync(path.join(dir, 'calls'), JSON.stringify(args) + '\\n');
let status = 0;

if (args[0] === 'image' && args[1] === 'inspect') {
  const image = args.at(-1);
  console.log(
    process.env.TEST_DEPLOY_SCENARIO === 'digest-mismatch'
      ? image.replace(/[a-f0-9]{64}$/, 'c'.repeat(64))
      : image,
  );
}
if (args[0] === 'container' && args[1] === 'inspect') {
  status = names.includes(args.at(-1)) ? 0 : 1;
}
if (
  args[0] === 'run' &&
  args.includes('--entrypoint') &&
  args.includes('nginx') &&
  args.includes('-t')
) {
  status =
    process.env.TEST_DEPLOY_SCENARIO === 'nginx-config-failure' ? 1 : 0;
}
if (args[0] === 'run' && args.includes('migrate') && args.includes('deploy')) {
  status =
    process.env.TEST_DEPLOY_SCENARIO === 'migration-failure' ? 1 : 0;
}
if (args[0] === 'run' && args.includes('-d')) {
  const nameIndex = args.indexOf('--name');
  if (nameIndex >= 0 && !names.includes(args[nameIndex + 1])) {
    names.push(args[nameIndex + 1]);
  }
}
if (args[0] === 'rename') {
  names = names.map((name) =>
    name === args[1] ? args[2] : name,
  );
}
if (args[0] === 'rm') {
  names = names.filter((name) => name !== args.at(-1));
}
if (args[0] === 'inspect') {
  const containerName = args.at(-1);
  const format = args[args.indexOf('--format') + 1] || '';
  if (format.includes('Health.Status')) {
    const failure =
      (process.env.TEST_DEPLOY_SCENARIO === 'api-health-failure' &&
        containerName === 'online-exam-staging-api') ||
      (process.env.TEST_DEPLOY_SCENARIO === 'web-health-failure' &&
        containerName === 'online-exam-staging-web');
    console.log(failure ? 'unhealthy' : 'healthy');
  } else {
    console.log('running');
  }
}
if (args[0] === 'ps') {
  const filter = args.find((value) => value.startsWith('name='));
  if (filter) {
    for (const name of names.filter((value) =>
      value.includes(filter.slice(5)),
    )) {
      console.log(name);
    }
  }
}

fs.writeFileSync(stateFile, JSON.stringify(names));
process.exitCode = status;
`,
      { mode: 0o755 },
    );

    try {
      const result = spawnSync(
        'bash',
        [
          path.resolve(__dirname, '../../deploy/staging.sh'),
          apiImage,
          webImage,
          sha,
        ],
        {
          env: {
            ...process.env,
            PATH: `${dir}:${process.env.PATH}`,
            DEPLOY_ENV_FILE: path.join(dir, 'server.env'),
            DEPLOY_TLS_DIR: tlsDir,
            TEST_DEPLOY_DIR: dir,
            TEST_DEPLOY_SCENARIO: scenario,
          },
          encoding: 'utf8',
          timeout: 15000,
        },
      );
      assert.ifError(result.error);
      assert.equal(
        result.status,
        scenario === 'success' || scenario === 'split-success' ? 0 : 1,
        result.stderr,
      );

      const calls = fs
        .readFileSync(path.join(dir, 'calls'), 'utf8')
        .trim()
        .split('\n')
        .map(JSON.parse);
      const finalNames = JSON.parse(
        fs.readFileSync(path.join(dir, 'state.json'), 'utf8'),
      );

      assert.deepEqual(
        calls.filter((call) => call[0] === 'pull').map((call) => call[1]),
        [apiImage, webImage],
        'staging must pull the exact API and Web digests supplied by CI',
      );
      const apiDigest = apiImage;
      const apiExecutionCalls = calls.filter(
        (call) => call[0] === 'run' && call.includes(apiDigest),
      );
      const expectedApiExecutionCalls =
        scenario === 'nginx-config-failure' || scenario === 'digest-mismatch'
          ? 0
          : scenario === 'migration-failure'
            ? 2
            : 3;
      assert.equal(
        apiExecutionCalls.length,
        expectedApiExecutionCalls,
        'staging must stop at the failed preflight/migration stage',
      );
      for (const call of apiExecutionCalls) {
        const nodeEnvIndex = call.indexOf('NODE_ENV=production');
        const deploymentEnvIndex = call.indexOf('DEPLOYMENT_ENV=staging');
        assert.ok(
          nodeEnvIndex > 0 && call[nodeEnvIndex - 1] === '--env',
          'every API execution must explicitly set NODE_ENV=production',
        );
        assert.ok(
          deploymentEnvIndex > 0 && call[deploymentEnvIndex - 1] === '--env',
          'every API execution must explicitly set DEPLOYMENT_ENV=staging',
        );
        const trustProxyIndex = call.indexOf('TRUST_PROXY=1');
        assert.ok(
          trustProxyIndex > 0 && call[trustProxyIndex - 1] === '--env',
          'every API execution must trust exactly the staging reverse proxy',
        );
      }

      assert.equal(
        calls.some((call) => call[0] === 'stop'),
        scenario !== 'migration-failure' &&
          scenario !== 'nginx-config-failure' &&
          scenario !== 'digest-mismatch',
      );
      assert.equal(
        calls.some((call) => call[0] === 'start'),
        scenario === 'api-health-failure' || scenario === 'web-health-failure',
      );

      if (scenario === 'nginx-config-failure') {
        assert.ok(
          calls.some(
            (call) =>
              call[0] === 'run' &&
              call.includes('--entrypoint') &&
              call.includes('nginx') &&
              call.includes('-t'),
          ),
        );
        assert.equal(
          calls.some((call) => call[0] === 'run' && call.includes('migrate')),
          false,
        );
      }

      if (scenario === 'success' || scenario === 'split-success') {
        assert.ok(finalNames.includes('online-exam-staging-api'));
        assert.ok(finalNames.includes('online-exam-staging-web'));
        assert.ok(finalNames.some((name) => name.includes('-rollback-')));
      } else if (scenario === 'web-health-failure') {
        assert.ok(finalNames.includes('online-exam-staging-api'));
        assert.ok(finalNames.includes('online-exam-staging-web'));
        assert.equal(
          finalNames.some((name) => name.includes('-rollback-')),
          false,
        );
      } else {
        assert.deepEqual(finalNames, ['online-exam-staging']);
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
}
