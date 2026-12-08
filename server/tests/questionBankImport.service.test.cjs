const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function loadImportService(questions) {
  const filename = path.resolve(
    __dirname,
    '../src/routes/questions/questionBankImport.service.ts',
  );
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const created = [];
  const prisma = {
    question: {
      findMany: async () => questions,
    },
  };
  const tx = {
    examQuestion: {
      create: async ({ data }) => {
        const row = { id: `snapshot-${created.length}`, ...data };
        created.push(row);
        return row;
      },
    },
  };
  const module = { exports: {} };
  vm.runInNewContext(
    code,
    {
      module,
      exports: module.exports,
      Map,
      require: (name) => {
        if (name === '../../lib/prisma') return { prisma };
        if (name === '../../lib/errors')
          return { notFound: (message) => new Error(message) };
        if (name === './examQuestions.service') {
          return {
            withNextOrder: async (_examId, run) => run(tx, 5),
          };
        }
        return require(name);
      },
    },
    { filename },
  );
  return {
    importBankQuestionsToExam: module.exports.importBankQuestionsToExam,
    created,
  };
}

test(
  'bank import copies MULTI and SINGLE answer keys into ordered exam snapshots',
  async () => {
    const questions = [
      {
        id: 'single',
        text: 'Single',
        options: ['A', 'B'],
        correctOptionIndex: 1,
        correctOptionIndexes: [1],
        type: 'SINGLE',
      },
      {
        id: 'multi',
        text: 'Multi',
        options: ['A', 'B', 'C'],
        correctOptionIndex: 0,
        correctOptionIndexes: [0, 2],
        type: 'MULTI',
      },
    ];
    const service = loadImportService(questions);
    const rows = await service.importBankQuestionsToExam('exam-1', [
      'multi',
      'single',
    ]);

    assert.equal(rows[0].questionId, 'multi');
    assert.equal(rows[0].order, 5);
    assert.equal(rows[0].typeSnapshot, 'MULTI');
    assert.deepEqual(Array.from(rows[0].correctOptionIndexesSnapshot), [0, 2]);
    assert.equal(rows[1].questionId, 'single');
    assert.equal(rows[1].order, 6);
    assert.equal(rows[1].typeSnapshot, 'SINGLE');
    assert.deepEqual(Array.from(rows[1].correctOptionIndexesSnapshot), [1]);
  },
);

test(
  'bank import falls back to the legacy correct index when the new array is empty',
  async () => {
    const service = loadImportService([
      {
        id: 'legacy',
        text: 'Legacy',
        options: ['A', 'B'],
        correctOptionIndex: 1,
        correctOptionIndexes: [],
        type: 'SINGLE',
      },
    ]);
    const rows = await service.importBankQuestionsToExam('exam-1', ['legacy']);

    assert.deepEqual(Array.from(rows[0].correctOptionIndexesSnapshot), [1]);
  },
);
