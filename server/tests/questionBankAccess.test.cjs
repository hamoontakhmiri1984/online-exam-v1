const test = require('node:test');
const assert = require('node:assert/strict');
const { withApi } = require('./helpers/questionBankApi.cjs');
const XLSX = require('xlsx');

function typedCsvForm() {
  const csv = [
    'text,o1,o2,o3,o4,o5,o6,correct,difficulty,type,correctIndexes',
    'Multi question,A,B,C,,,,1,Medium,MULTI,"1,3"',
    'True false question,True,False,,,,,2,Easy,TRUE_FALSE,2',
  ].join('\n');
  const form = new FormData();
  form.append(
    'file',
    new Blob([csv], { type: 'text/csv' }),
    'typed-questions.csv',
  );
  return form;
}

function csvForm() {
  const form = new FormData();
  form.append(
    'file',
    new Blob(
      ['text,o1,o2,o3,o4,o5,o6,correct,difficulty\nQuestion?,A,B,,,,,1,Easy\n'],
      { type: 'text/csv' },
    ),
    'questions.csv',
  );
  return form;
}
const mutations = [
  ['POST', '/', { name: 'New bank', category: 'General' }],
  ['PUT', '/b1', { name: 'Renamed', category: 'General' }],
  ['DELETE', '/b1'],
  ['POST', '/b1/questions'],
  ['POST', '/b1/questions/bulk'],
  ['POST', '/b1/questions/import-excel'],
  ['PUT', '/b1/questions/q1'],
  ['DELETE', '/b1/questions/q1'],
];
test('HTTP: anonymous requests are rejected by the real auth middleware', (t) =>
  withApi(t, async (request) => {
    assert.equal((await request(null, 'GET', '/')).status, 401);
  }));
test('HTTP: SuperAdmin reads banks/questions but every mutation returns 403 without writes', (t) =>
  withApi(t, async (request, f) => {
    for (const endpoint of ['/', '/b1', '/b1/questions']) {
      const res = await request('SuperAdmin:admin', 'GET', endpoint);
      assert.equal(res.status, 200, endpoint);
      assert.ok(await res.json());
    }
    const exportResponse = await request(
      'SuperAdmin:admin',
      'GET',
      '/b1/questions/export',
    );
    assert.equal(exportResponse.status, 200);
    assert.match(
      exportResponse.headers.get('content-type') ?? '',
      /application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet/,
    );
    for (const [method, endpoint, body] of mutations) {
      assert.equal(
        (await request('SuperAdmin:admin', method, endpoint, body)).status,
        403,
        `${method} ${endpoint}`,
      );
    }
    assert.equal(f.writes(), 0);
  }));
test('HTTP: Student cannot read or mutate any bank endpoint', (t) =>
  withApi(t, async (request, f) => {
    for (const endpoint of [
      '/',
      '/b1',
      '/b1/questions',
      '/b1/questions/export',
    ])
      assert.equal((await request('Student:s1', 'GET', endpoint)).status, 403);
    for (const [method, endpoint, body] of mutations)
      assert.equal(
        (await request('Student:s1', method, endpoint, body)).status,
        403,
      );
    assert.equal(f.writes(), 0);
  }));
test('HTTP: another Instructor cannot read or mutate the owner bank', (t) =>
  withApi(t, async (request, f) => {
    assert.deepEqual(
      (await (await request('Instructor:other', 'GET', '/')).json()).items,
      [],
    );
    for (const endpoint of [
      '/b1',
      '/b1/questions',
      '/b1/questions/export',
    ])
      assert.equal(
        (await request('Instructor:other', 'GET', endpoint)).status,
        403,
      );
    for (const [method, endpoint, body] of mutations
      .slice(1)
      .filter(([, p]) => !p.endsWith('import-excel'))) {
      const data = endpoint.endsWith('/bulk')
        ? [f.question]
        : (body ?? f.question);
      assert.equal(
        (await request('Instructor:other', method, endpoint, data)).status,
        403,
        `${method} ${endpoint}`,
      );
    }
    assert.equal(
      (
        await request(
          'Instructor:other',
          'POST',
          '/b1/questions/import-excel',
          csvForm(),
        )
      ).status,
      403,
    );
    assert.equal(f.writes(), 0);
  }));
test('HTTP: owner reads and manages own bank and questions', (t) =>
  withApi(t, async (request, f) => {
    for (const endpoint of ['/', '/b1', '/b1/questions'])
      assert.equal(
        (await request('Instructor:owner', 'GET', endpoint)).status,
        200,
      );
    assert.equal(
      (await request('Instructor:owner', 'GET', '/b1/questions/export')).status,
      200,
    );
    for (const [method, endpoint, body] of mutations.filter(
      ([, p]) => !p.endsWith('import-excel'),
    )) {
      const data = endpoint.endsWith('/bulk')
        ? [f.question]
        : (body ?? f.question);
      const expected =
        method === 'DELETE' ? 204 : method === 'POST' ? 201 : 200;
      assert.equal(
        (await request('Instructor:owner', method, endpoint, data)).status,
        expected,
        `${method} ${endpoint}`,
      );
    }
    const imported = await request(
      'Instructor:owner',
      'POST',
      '/b1/questions/import-excel',
      csvForm(),
    );
    assert.equal(imported.status, 201);
    assert.equal((await imported.json()).created.length, 1);
    assert.equal(f.writes(), 8);
  }));
test('HTTP: question ID belonging to another bank cannot bypass parent ownership', (t) =>
  withApi(t, async (request, f) => {
    for (const method of ['PUT', 'DELETE'])
      assert.equal(
        (
          await request(
            'Instructor:owner',
            method,
            '/b1/questions/foreign-question',
            f.question,
          )
        ).status,
        404,
      );
    assert.equal(f.writes(), 0);
  }));

test('HTTP: typed CSV imports persist MULTI and TRUE_FALSE answer keys', (t) =>
  withApi(t, async (request, f) => {
    const csvRows = [
      'text,o1,o2,o3,o4,o5,o6,correct,difficulty,type,correctIndexes',
      'Multi question,A,B,C,,,,1,Medium,MULTI,"1,3"',
      'True false question,True,False,,,,,2,Easy,TRUE_FALSE,2',
    ];
    const rawWorkbook = XLSX.read(csvRows.join('\\n'), { type: 'string' });
    const rawRows = XLSX.utils.sheet_to_json(
      rawWorkbook.Sheets[rawWorkbook.SheetNames[0]],
      { header: 1, defval: '' },
    );
    console.log('typed-import-csv-debug', JSON.stringify(rawRows));

    const response = await request(
      'Instructor:owner',
      'POST',
      '/b1/questions/import-excel',
      typedCsvForm(),
    );
    assert.equal(response.status, 201);
    const result = await response.json();

    assert.equal(result.errors.length, 0, JSON.stringify(result.errors));
    assert.equal(result.created.length, 2);
    assert.deepEqual(
      result.created.map((question) => ({
        type: question.type,
        correctOptionIndex: question.correctOptionIndex,
        correctOptionIndexes: question.correctOptionIndexes,
      })),
      [
        {
          type: 'MULTI',
          correctOptionIndex: 0,
          correctOptionIndexes: [0, 2],
        },
        {
          type: 'TRUE_FALSE',
          correctOptionIndex: 1,
          correctOptionIndexes: [1],
        },
      ],
    );
    assert.equal(f.createdQuestions.length, 2);
    assert.equal(f.writes(), 2);
  }));

test('HTTP: typed question export produces a valid XLSX with every correct answer', (t) =>
  withApi(
    t,
    async (request) => {
      const response = await request(
        'Instructor:owner',
        'GET',
        '/b1/questions/export',
      );
      assert.equal(response.status, 200);
      assert.match(
        response.headers.get('content-type') ?? '',
        /application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet/,
      );

      const bytes = Buffer.from(await response.arrayBuffer());
      const workbook = XLSX.read(bytes, { type: 'buffer' });
      const rows = XLSX.utils.sheet_to_json(
        workbook.Sheets[workbook.SheetNames[0]],
        { header: 1, defval: '' },
      );
      assert.equal(rows[0][9], 'نوع سوال (SINGLE/MULTI/TRUE_FALSE - اختیاری)');
      assert.equal(rows[0][10], 'شماره گزینه‌های صحیح (مثلاً 1,3 - اختیاری)');
      assert.deepEqual(
        rows.slice(1).map((row) => [row[9], row[10]]),
        [
          ['MULTI', '1,3'],
          ['TRUE_FALSE', '2'],
        ],
      );
    },
    {
      questionRows: [
        {
          id: 'multi',
          bankId: 'b1',
          text: 'Multi question',
          options: ['A', 'B', 'C'],
          correctOptionIndex: 0,
          correctOptionIndexes: [0, 2],
          type: 'MULTI',
          difficulty: 'Medium',
        },
        {
          id: 'true-false',
          bankId: 'b1',
          text: 'True false question',
          options: ['True', 'False'],
          correctOptionIndex: 1,
          correctOptionIndexes: [1],
          type: 'TRUE_FALSE',
          difficulty: 'Easy',
        },
      ],
    },
  ));

test('HTTP: legacy bank questions serialize as single-answer while new multi-answer keys round-trip', (t) =>
  withApi(t, async (request, f) => {
    const legacy = await request('Instructor:owner', 'GET', '/b1/questions');
    assert.equal(legacy.status, 200);
    const legacyQuestion = (await legacy.json()).items[0];
    assert.equal(legacyQuestion.type, 'SINGLE');
    assert.deepEqual(legacyQuestion.correctOptionIndexes, [0]);

    const multi = await request('Instructor:owner', 'POST', '/b1/questions', {
      text: 'Which options are correct?',
      options: ['A', 'B', 'C'],
      correctOptionIndex: 0,
      correctOptionIndexes: [0, 2],
      type: 'MULTI',
      difficulty: 'Medium',
    });
    assert.equal(multi.status, 201);
    const saved = await multi.json();
    assert.equal(saved.type, 'MULTI');
    assert.deepEqual(saved.correctOptionIndexes, [0, 2]);
    assert.equal(saved.correctOptionIndex, 0);
    assert.equal(f.writes(), 1);
  }));
