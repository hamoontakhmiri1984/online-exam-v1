import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { addQuestion, addQuestionsBulk, addQuestionsFromBank } from '../src/api/questionApi';
import QuestionSources from '../src/pages/QuestionsPage/components/QuestionSources';
import QuestionCard from '../src/pages/QuestionsPage/components/QuestionCard';
import QuestionFormModal from '../src/pages/QuestionsPage/components/QuestionFormModal';
import QuestionEditorFields from '../src/components/QuestionEditorFields';
import { validateQuestionFields } from '../src/utils/questionFieldValidation';
import QuestionsPage from '../src/pages/QuestionsPage/QuestionsPage';
import { routes } from '../src/routes/routeConfig';

const question = { id: 'q1', examId: 'exam1', text: 'سؤال مستقیم', options: ['اول', 'دوم'], correctOptionIndex: 1 };

test('exam question route loads the exam editor instead of the bank directory', async () => {
  const route = routes.find(item => item.path === '/exams/:examId/questions');
  assert.ok(route?.protected);
  // Exercise the actual lazy module used by the router, not a source-text match.
  const lazy = route!.Component as unknown as { _init: (payload: unknown) => unknown; _payload: unknown };
  let component: unknown;
  try { component = lazy._init(lazy._payload); } catch (pending) {
    await pending;
    component = lazy._init(lazy._payload);
  }
  assert.equal(component, QuestionsPage);
});

test('manual and bulk questions need only an exam; bank import preserves source IDs', async () => {
  const original = globalThis.fetch;
  const requests: { path: string; body: unknown }[] = [];
  globalThis.fetch = (async (input, init) => {
    requests.push({ path: new URL(String(input)).pathname, body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify(question), { status: 201 });
  }) as typeof fetch;
  try {
    await addQuestion(question);
    await addQuestionsBulk([question]);
    await addQuestionsFromBank('exam1', ['bank-question-2']);
    const body = { text: question.text, options: question.options, correctOptionIndex: 1 };
    assert.deepEqual(requests, [
      { path: '/exams/exam1/questions', body },
      { path: '/exams/exam1/questions/bulk', body: [body] },
      { path: '/exams/exam1/questions/from-bank', body: { questionIds: ['bank-question-2'] } },
    ]);
  } finally { globalThis.fetch = original; }
});

test('three visible source actions are independent and bank creation is never required', () => {
  const calls: string[] = [];
  const props = { onManual: () => calls.push('manual'), onExcel: () => calls.push('excel'), onBank: () => calls.push('bank') };
  const tree = QuestionSources(props);
  for (const button of tree.props.children) button.props.onClick();
  assert.deepEqual(calls, ['manual', 'excel', 'bank']);
  const html = renderToString(createElement(QuestionSources, props));
  for (const label of ['نوشتن سؤال', 'ورود از اکسل', 'انتخاب از بانک سؤال']) assert.ok(html.includes(label));
  assert.ok(html.includes('اختیاری'));
});

test('read-only exam questions expose answers but no mutation controls', () => {
  const html = renderToString(createElement(QuestionCard, { question, index: 0, canEdit: false, onEdit: () => {}, onDelete: () => {} }));
  assert.ok(html.includes('پاسخ صحیح'));
  assert.ok(html.includes('دوم'));
  assert.doesNotMatch(html, /<button/);
});

test('failed save remains visible inside the manual question form with entered content', () => {
  const noop = () => {};
  const html = renderToString(createElement(QuestionFormModal, {
    isOpen: true, isEditing: false, isSubmitting: false, fieldErrors: null,
    text: question.text, options: question.options, correctOptionIndex: 1,
    error: 'ذخیره انجام نشد', onTextChange: noop, onCorrectOptionChange: noop,
    onOptionTextChange: noop, onAddOption: noop, onRemoveOption: noop, onSubmit: noop, onClose: noop,
  }));
  assert.ok(html.includes('سؤال مستقیم'));
  assert.ok(html.includes('ذخیره انجام نشد'));
  assert.ok(html.includes('role="alert"'));
});


test('Persian CSV works with and without BOM and real Excel works without any bank', async () => {
  const { parseQuestionsFromExcel } = await import('../src/utils/questionExcel');
  const XLSX = await import('xlsx');
  const csv = 'سوال,گزینه A,گزینه B,پاسخ صحیح\nسؤال از فایل,اول,دوم,B\n';
  for (const prefix of ['', '\uFEFF']) {
    const parsed = await parseQuestionsFromExcel(new File([prefix + csv], 'questions.csv'));
    assert.deepEqual(parsed.questions, [{ text: 'سؤال از فایل', options: ['اول', 'دوم'], correctOptionIndex: 1, correctOptionIndexes: [1], type: 'SINGLE' }]);
  }
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ['سوال', 'گزینه A', 'گزینه B', 'پاسخ صحیح'], ['سؤال اکسل', 'اول', 'دوم', 'B'],
  ]), 'Questions');
  const parsed = await parseQuestionsFromExcel(new File([XLSX.write(workbook, { type: 'array', bookType: 'xlsx' })], 'questions.xlsx'));
  assert.equal(parsed.questions[0].text, 'سؤال اکسل');
  assert.equal(parsed.questions[0].correctOptionIndex, 1);
});


test('server question bank XLSX export round-trips MULTI and TRUE_FALSE keys', async () => {
  const { parseQuestionsFromExcel } = await import('../src/utils/questionExcel');
  const XLSX = await import('xlsx');
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([
      [
        'متن سوال',
        'گزینه ۱',
        'گزینه ۲',
        'گزینه ۳',
        'گزینه ۴',
        'گزینه ۵ (اختیاری)',
        'گزینه ۶ (اختیاری)',
        'شماره گزینه‌ی صحیح',
        'سطح دشواری (Easy/Medium/Hard - اختیاری)',
        'نوع سوال (SINGLE/MULTI/TRUE_FALSE - اختیاری)',
        'شماره گزینه‌های صحیح (مثلاً 1,3 - اختیاری)',
      ],
      [
        'Which answers are correct?',
        'A',
        'B',
        'C',
        '',
        '',
        '',
        1,
        'Medium',
        'MULTI',
        '1,3',
      ],
      [
        'Earth orbits the Sun.',
        'True',
        'False',
        '',
        '',
        '',
        '',
        2,
        'Easy',
        'TRUE_FALSE',
        '2',
      ],
    ]),
    'Questions',
  );

  const file = new File(
    [XLSX.write(workbook, { type: 'array', bookType: 'xlsx' })],
    'question-bank-export.xlsx',
  );
  const parsed = await parseQuestionsFromExcel(file);

  assert.equal(parsed.skippedRows, 0);
  assert.deepEqual(
    parsed.questions.map((question) => ({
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
});

type TestElementProps = {
  children?: ReactNode;
  [key: string]: unknown;
};

function findElements(
  node: ReactNode,
  type: string,
): Array<ReactElement<TestElementProps>> {
  if (Array.isArray(node)) {
    return node.flatMap((child) => findElements(child, type));
  }
  if (!isValidElement(node)) return [];

  const element = node as ReactElement<TestElementProps>;
  return [
    ...(element.type === type ? [element] : []),
    ...findElements(element.props.children, type),
  ];
}

test('MULTI authoring uses independent checkboxes and preserves the complete answer key', () => {
  const changes: number[][] = [];
  const tree = QuestionEditorFields({
    text: 'Which answers are correct?',
    options: ['A', 'B', 'C'],
    correctOptionIndex: 0,
    correctOptionIndexes: [0],
    questionType: 'MULTI',
    onQuestionTypeChange: () => {},
    onCorrectOptionIndexesChange: (indexes) => changes.push(indexes),
    onTextChange: () => {},
    onOptionChange: () => {},
    onCorrectOptionChange: () => {},
    onAddOption: () => {},
    onRemoveOption: () => {},
  });

  const answerControls = findElements(tree, 'input').filter(
    (element) => element.props.type === 'checkbox',
  );
  assert.equal(answerControls.length, 3);
  assert.deepEqual(
    answerControls.map((element) => element.props.checked),
    [true, false, false],
  );

  const selectSecond = answerControls[1].props.onChange as () => void;
  selectSecond();
  assert.deepEqual(changes[0], [0, 1]);

  const deselectFirst = answerControls[0].props.onChange as () => void;
  deselectFirst();
  assert.deepEqual(changes[1], []);
});

test('TRUE_FALSE authoring locks the two choices and exposes one radio answer', () => {
  const changes: number[][] = [];
  const tree = QuestionEditorFields({
    text: 'The Earth orbits the Sun.',
    options: ['درست', 'نادرست'],
    correctOptionIndex: 0,
    correctOptionIndexes: [0],
    questionType: 'TRUE_FALSE',
    onQuestionTypeChange: () => {},
    onCorrectOptionIndexesChange: (indexes) => changes.push(indexes),
    onTextChange: () => {},
    onOptionChange: () => {},
    onCorrectOptionChange: () => {},
    onAddOption: () => {},
    onRemoveOption: () => {},
  });

  const controls = findElements(tree, 'input');
  const answers = controls.filter((element) => element.props.type === 'radio');
  const optionFields = controls.filter(
    (element) => typeof element.props['aria-label'] === 'string'
      && String(element.props['aria-label']).startsWith('گزینه '),
  );

  assert.equal(answers.length, 2);
  assert.deepEqual(
    answers.map((element) => element.props.checked),
    [true, false],
  );
  assert.equal(optionFields.length, 2);
  assert.deepEqual(
    optionFields.map((element) => element.props.value),
    ['درست', 'نادرست'],
  );
  assert.ok(optionFields.every((element) => element.props.readOnly));

  const buttons = findElements(tree, 'button');
  assert.equal(buttons.length, 0);
  (answers[1].props.onChange as () => void)();
  assert.deepEqual(changes[0], [1]);
});

test('question text and option validation reports each missing textbox separately', () => {
  assert.deepEqual(
    validateQuestionFields('', ['', 'متن گزینه دوم']),
    {
      text: 'متن سؤال را وارد کنید.',
      options: ['متن این گزینه را وارد کنید.', undefined],
    },
  );
  assert.deepEqual(
    validateQuestionFields('س', ['گزینه اول', 'گزینه دوم']),
    { text: 'متن سؤال باید حداقل دو حرف داشته باشد.', options: [undefined, undefined] },
  );
  assert.equal(validateQuestionFields('متن سؤال', ['گزینه اول', 'گزینه دوم']), null);
});

test('question editor associates each error with its own textbox and renders it once beneath', () => {
  const html = renderToString(createElement(QuestionEditorFields, {
    text: '',
    options: ['', 'گزینه معتبر'],
    correctOptionIndex: 0,
    textError: 'متن سؤال را وارد کنید.',
    optionErrors: ['متن این گزینه را وارد کنید.', undefined],
    onTextChange: () => {},
    onOptionChange: () => {},
    onCorrectOptionChange: () => {},
  }));
  assert.ok(html.includes('aria-describedby="question-editor-text-error"'));
  assert.ok(html.includes('id="question-editor-text-error"'));
  assert.ok(html.includes('aria-describedby="question-editor-option-error-0"'));
  assert.ok(html.includes('id="question-editor-option-error-0"'));
  assert.equal((html.match(/متن سؤال را وارد کنید\./g) ?? []).length, 1);
  assert.equal((html.match(/متن این گزینه را وارد کنید\./g) ?? []).length, 1);
});
