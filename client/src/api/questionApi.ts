import { apiRequest } from '../lib/apiClient';

export type QuestionType = 'SINGLE' | 'MULTI' | 'TRUE_FALSE';

export type Question = {
  id: string;
  examId: string;
  questionId?: string | null;
  text: string;
  options: string[];
  // Keep the scalar field for older consumers and exact legacy grading.
  correctOptionIndex: number;
  correctOptionIndexes?: number[];
  type?: QuestionType;
};

export type QuestionInput = Pick<Question, 'text' | 'options' | 'correctOptionIndex'> &
  Partial<Pick<Question, 'correctOptionIndexes' | 'type'>>;

export function getQuestionsByExamId(examId: string): Promise<Question[]> {
  return apiRequest<Question[]>('/exams/' + examId + '/questions');
}

export function getQuestionCountByExamId(examId: string): Promise<number> {
  return apiRequest<{ count: number }>('/exams/' + examId + '/questions/count').then(
    (res) => res.count
  );
}

function serializeQuestionInput(question: QuestionInput) {
  return {
    text: question.text,
    options: question.options,
    correctOptionIndex: question.correctOptionIndex,
    ...(question.type ? { type: question.type } : {}),
    ...(question.correctOptionIndexes
      ? { correctOptionIndexes: question.correctOptionIndexes }
      : {}),
  };
}

export function addQuestion(
  question: QuestionInput & { examId: string }
): Promise<Question> {
  return apiRequest<Question>('/exams/' + question.examId + '/questions', {
    method: 'POST',
    body: serializeQuestionInput(question),
  });
}

// All questions in a bulk request must belong to the same exam.
export function addQuestionsBulk(
  newQuestions: (QuestionInput & { examId: string })[]
): Promise<Question[]> {
  if (newQuestions.length === 0) return Promise.resolve([]);
  const examId = newQuestions[0].examId;
  return apiRequest<Question[]>('/exams/' + examId + '/questions/bulk', {
    method: 'POST',
    body: newQuestions.map(serializeQuestionInput),
  });
}

export function updateQuestion(
  id: string,
  updated: QuestionInput & { examId: string }
): Promise<Question> {
  return apiRequest<Question>('/exams/' + updated.examId + '/questions/' + id, {
    method: 'PUT',
    body: serializeQuestionInput(updated),
  });
}

export function deleteQuestion(examId: string, id: string): Promise<void> {
  return apiRequest<void>('/exams/' + examId + '/questions/' + id, {
    method: 'DELETE',
  });
}

// Keep bank identity on the server; copying via /bulk would consume quota again.
export function addQuestionsFromBank(examId: string, questionIds: string[]): Promise<Question[]> {
  return apiRequest<Question[]>('/exams/' + examId + '/questions/from-bank', {
    method: 'POST', body: { questionIds },
  });
}
