import test from 'node:test';
import assert from 'node:assert/strict';
import { Children, createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import QuestionEditorFields from '../src/components/QuestionEditorFields';
import { addQuestion } from '../src/api/questionApi';

const noop = () => {};

test('multi-answer editor renders checkboxes and marks every correct option', () => {
  const html = renderToString(createElement(QuestionEditorFields, {
    text: 'کدام گزینه‌ها درست هستند؟',
    options: ['اول', 'دوم', 'سوم'],
    questionType: 'MULTI',
    correctOptionIndex: 0,
    correctOptionIndexes: [0, 2],
    onQuestionTypeChange: noop,
    onCorrectOptionChange: noop,
    onCorrectOptionIndexesChange: noop,
    onTextChange: noop,
    onOptionChange: noop,
  }));

  assert.ok(html.includes('چندپاسخی'));
  assert.equal((html.match(/type="checkbox"/g) ?? []).length, 3);
  assert.equal((html.match(/checked=""/g) ?? []).length, 2);
});

function collectElements(node: ReactNode): ReactElement[] {
  return Children.toArray(node).flatMap((child) => {
    if (!isValidElement(child)) return [];
    const nested = (child.props as { children?: ReactNode }).children;
    return [child, ...collectElements(nested)];
  });
}

test('true-false editor locks its two option labels and uses a single radio answer', () => {
  const tree = QuestionEditorFields({
    text: 'این گزاره درست است.',
    options: ['درست', 'نادرست'],
    questionType: 'TRUE_FALSE',
    correctOptionIndex: 1,
    correctOptionIndexes: [1],
    onQuestionTypeChange: noop,
    onCorrectOptionChange: noop,
    onCorrectOptionIndexesChange: noop,
    onTextChange: noop,
    onOptionChange: noop,
    onAddOption: noop,
    onRemoveOption: noop,
  });
  const elements = collectElements(tree);
  const optionInputs = elements.filter(
    (element) =>
      element.type === 'input' &&
      String((element.props as { id?: string }).id ?? '').startsWith('question-editor-option-'),
  );
  const answerControls = elements.filter(
    (element) =>
      element.type === 'input' &&
      (element.props as { type?: string }).type === 'radio',
  );

  assert.equal(optionInputs.length, 2);
  assert.ok(optionInputs.every((element) => (element.props as { readOnly?: boolean }).readOnly === true));
  assert.equal(answerControls.length, 2);
  assert.ok(!elements.some((element) =>
    element.type === 'button' &&
    String((element.props as { children?: ReactNode }).children ?? '').includes('افزودن گزینه'),
  ));
});

test('typed exam question API persists the full answer key and type', async () => {
  const originalFetch = globalThis.fetch;
  let requestBody: unknown;
  globalThis.fetch = (async (_input, init) => {
    requestBody = JSON.parse(String(init?.body));
    return new Response(JSON.stringify({
      id: 'q-multi',
      examId: 'exam-1',
      text: 'Which options are correct?',
      options: ['A', 'B', 'C'],
      correctOptionIndex: 0,
      correctOptionIndexes: [0, 2],
      type: 'MULTI',
    }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const saved = await addQuestion({
      examId: 'exam-1',
      text: 'Which options are correct?',
      options: ['A', 'B', 'C'],
      correctOptionIndex: 0,
      correctOptionIndexes: [0, 2],
      type: 'MULTI',
    });
    assert.deepEqual(requestBody, {
      text: 'Which options are correct?',
      options: ['A', 'B', 'C'],
      correctOptionIndex: 0,
      type: 'MULTI',
      correctOptionIndexes: [0, 2],
    });
    assert.equal(saved.type, 'MULTI');
    assert.deepEqual(saved.correctOptionIndexes, [0, 2]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
