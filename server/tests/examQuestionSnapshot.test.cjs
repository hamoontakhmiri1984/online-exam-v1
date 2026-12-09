const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function createRedis(options = {}) {
  const values = new Map();
  return {
    isReady: true,
    values,
    async get(key) {
      if (options.failGet) throw new Error('redis unavailable');
      return values.get(key) ?? null;
    },
    async set(key, value, config = {}) {
      if (options.failSet) throw new Error('redis unavailable');
      values.set(key, String(value));
      assert.equal(config.EX, 20 * 60);
      return 'OK';
    },
    async del(key) {
      if (options.failDel) throw new Error('redis unavailable');
      return values.delete(key) ? 1 : 0;
    },
  };
}

function loadSnapshotCache({ redis, loadRows }) {
  const filename = path.resolve(
    __dirname,
    '../src/lib/examQuestionSnapshot.ts',
  );
  const source = fs.readFileSync(filename, 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const module = { exports: {} };
  const prisma = {
    examQuestion: {
      findMany: loadRows,
    },
  };
  vm.runInNewContext(
    code,
    {
      module,
      exports: module.exports,
      require: (name) => {
        if (name === './prisma') return { prisma };
        if (name === './redis') return { redis };
        if (name === './logger') return { logEvent() {} };
        return require(name);
      },
      Map,
      Promise,
      JSON,
      Error,
    },
    { filename },
  );
  return module.exports;
}

function question(examId, text) {
  return {
    id: 'question-1',
    examId,
    questionId: null,
    order: 0,
    textSnapshot: text,
    optionsSnapshot: ['A', 'B'],
    typeSnapshot: 'SINGLE',
    correctIndexSnapshot: 1,
    correctOptionIndexesSnapshot: [1],
  };
}

test('question cache is scoped by exam revision', async () => {
  const redis = createRedis();
  let currentText = 'version zero';
  let databaseReads = 0;
  const cache = loadSnapshotCache({
    redis,
    loadRows: async () => {
      databaseReads++;
      return [question('exam-1', currentText)];
    },
  });

  const first = await cache.getExamQuestionSnapshot('exam-1', 0);
  assert.equal(first[0].textSnapshot, 'version zero');
  assert.equal(databaseReads, 1);

  currentText = 'version one';
  const cached = await cache.getExamQuestionSnapshot('exam-1', 0);
  assert.equal(cached[0].textSnapshot, 'version zero');
  assert.equal(databaseReads, 1);

  const updated = await cache.getExamQuestionSnapshot('exam-1', 1);
  assert.equal(updated[0].textSnapshot, 'version one');
  assert.equal(databaseReads, 2);
});

test('concurrent cache misses in one API process share a single PostgreSQL read', async () => {
  const redis = createRedis();
  let databaseReads = 0;
  const cache = loadSnapshotCache({
    redis,
    loadRows: async () => {
      databaseReads++;
      await new Promise((resolve) => setTimeout(resolve, 20));
      return [question('exam-2', 'shared load')];
    },
  });

  const results = await Promise.all(
    Array.from({ length: 30 }, () =>
      cache.getExamQuestionSnapshot('exam-2', 4),
    ),
  );

  assert.equal(databaseReads, 1);
  assert.ok(results.every((rows) => rows[0].textSnapshot === 'shared load'));
});

test('legacy cached snapshots receive safe single-answer defaults', async () => {
  const redis = createRedis();
  const key = 'exam:questions:v1:exam-legacy:3';
  const legacyQuestion = question('exam-legacy', 'legacy cache');
  delete legacyQuestion.typeSnapshot;
  delete legacyQuestion.correctOptionIndexesSnapshot;
  redis.values.set(key, JSON.stringify([legacyQuestion]));

  let databaseReads = 0;
  const cache = loadSnapshotCache({
    redis,
    loadRows: async () => {
      databaseReads++;
      return [question('exam-legacy', 'fresh snapshot')];
    },
  });

  const rows = await cache.getExamQuestionSnapshot('exam-legacy', 3);
  assert.equal(rows[0].textSnapshot, 'legacy cache');
  assert.equal(rows[0].typeSnapshot, 'SINGLE');
  assert.equal(rows[0].correctOptionIndexesSnapshot.length, 1);
  assert.equal(rows[0].correctOptionIndexesSnapshot[0], 1);
  assert.equal(databaseReads, 0);
  assert.equal(redis.values.has(key), true);
});

test('invalid cache data is discarded and refreshed from PostgreSQL', async () => {
  const redis = createRedis();
  const key = 'exam:questions:v1:exam-3:2';
  redis.values.set(key, '{invalid json');
  let databaseReads = 0;
  const cache = loadSnapshotCache({
    redis,
    loadRows: async () => {
      databaseReads++;
      return [question('exam-3', 'fresh data')];
    },
  });

  const rows = await cache.getExamQuestionSnapshot('exam-3', 2);
  assert.equal(rows[0].textSnapshot, 'fresh data');
  assert.equal(databaseReads, 1);
  assert.equal(JSON.parse(redis.values.get(key))[0].textSnapshot, 'fresh data');
});

test('Redis outage does not block authoritative PostgreSQL question reads', async () => {
  const redis = createRedis({ failGet: true, failSet: true });
  let databaseReads = 0;
  const cache = loadSnapshotCache({
    redis,
    loadRows: async () => {
      databaseReads++;
      return [question('exam-4', 'database fallback')];
    },
  });

  const rows = await cache.getExamQuestionSnapshot('exam-4', 0);
  assert.equal(rows[0].textSnapshot, 'database fallback');
  assert.equal(databaseReads, 1);
});

test('post-commit invalidation deletes only the previous revision key', async () => {
  const redis = createRedis();
  const cache = loadSnapshotCache({
    redis,
    loadRows: async () => [question('exam-5', 'snapshot')],
  });

  await cache.getExamQuestionSnapshot('exam-5', 6);
  await cache.getExamQuestionSnapshot('exam-5', 7);
  await cache.invalidateExamQuestionSnapshot('exam-5', 6);

  assert.equal(redis.values.has('exam:questions:v1:exam-5:6'), false);
  assert.equal(redis.values.has('exam:questions:v1:exam-5:7'), true);
});
