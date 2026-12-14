import test from 'node:test';
import assert from 'node:assert/strict';

import { getStudentAttemptState } from '../src/pages/ExamsPage/components/ExamRow';

test('first attempt is available and defaults to one allowed attempt', () => {
  const state = getStudentAttemptState({ status: 'upcoming' });
  assert.equal(state.attemptsUsed, 0);
  assert.equal(state.maxAttempts, 1);
  assert.equal(state.remainingAttempts, 1);
  assert.equal(state.canStart, true);
  assert.equal(state.buttonLabel, 'شروع آزمون');
});

test('a completed attempt exposes the retake while attempts remain', () => {
  const state = getStudentAttemptState({
    attemptsUsed: 1,
    maxAttempts: 3,
    status: 'upcoming',
  });
  assert.equal(state.remainingAttempts, 2);
  assert.equal(state.canStart, true);
  assert.equal(state.buttonLabel, 'تلاش مجدد');
});

test('the limit blocks further attempts', () => {
  const state = getStudentAttemptState({
    attemptsUsed: 2,
    maxAttempts: 2,
    status: 'upcoming',
  });
  assert.equal(state.remainingAttempts, 0);
  assert.equal(state.canStart, false);
  assert.equal(state.buttonLabel, 'فرصت تمام شد');
  assert.ok(state.disabledReason);
});

test('the shared exam window blocks attempts even when quota remains', () => {
  const state = getStudentAttemptState({
    attemptsUsed: 1,
    maxAttempts: 3,
    status: 'completed',
  });
  assert.equal(state.remainingAttempts, 2);
  assert.equal(state.canStart, false);
  assert.equal(state.buttonLabel, 'مهلت پایان یافت');
});

test('draft exams cannot be started', () => {
  const state = getStudentAttemptState({
    attemptsUsed: 0,
    maxAttempts: 5,
    status: 'draft',
  });
  assert.equal(state.canStart, false);
  assert.equal(state.buttonLabel, 'منتشر نشده');
});

test('invalid counts are bounded to a safe UI state', () => {
  const state = getStudentAttemptState({
    attemptsUsed: -4,
    maxAttempts: 0,
    status: 'upcoming',
  });
  assert.equal(state.attemptsUsed, 0);
  assert.equal(state.maxAttempts, 1);
  assert.equal(state.remainingAttempts, 1);
});
