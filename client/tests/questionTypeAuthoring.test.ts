import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import QuestionEditorFields from '../src/components/QuestionEditorFields';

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

test('true-false editor locks its two option labels and uses a single radio answer', () => {
  const html = renderToString(createElement(QuestionEditorFields, {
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
  }));

  assert.ok(html.includes('درست / نادرست'));
  assert.equal((html.match(/type="radio"/g) ?? []).length, 2);
  assert.equal((html.match(/readonly=""/g) ?? []).length, 2);
  assert.ok(!html.includes('افزودن گزینه'));
  assert.ok(!html.includes('حذف گزینه'));
});
