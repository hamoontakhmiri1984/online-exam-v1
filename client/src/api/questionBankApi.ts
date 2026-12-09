import { collectListPages, listQueryString, type ListQuery, type ListPage } from '../lib/listPagination';
import type { Category } from '../constants/categories';
import {
  apiRequest,
  apiMultipartRequest,
  apiBlobRequest,
} from '../lib/apiClient';
import type { QuestionType } from './questionApi';

export type QuestionDifficulty = 'Easy' | 'Medium' | 'Hard';

export type QuestionBank = {
  id: string;
  name: string;
  category: Category;
  instructorId: string;
  questionCount: number;
};

export type BankQuestion = {
  usedInPractice?: boolean;
  id: string;
  bankId: string;
  text: string;
  options: string[];
  correctOptionIndex: number;
  correctOptionIndexes?: number[];
  type?: QuestionType;
  difficulty: QuestionDifficulty;
};

export type QuestionBankInput = {
  name: string;
  category: Category;
};

export type BankQuestionInput = {
  text: string;
  options: string[];
  correctOptionIndex: number;
  correctOptionIndexes?: number[];
  type?: QuestionType;
  difficulty?: QuestionDifficulty;
};

export function getQuestionBanksPage(query: ListQuery = {}): Promise<ListPage<QuestionBank>> {
  return apiRequest<ListPage<QuestionBank>>('/banks' + listQueryString(query));
}

export function getQuestionBanks(): Promise<QuestionBank[]> {
  return collectListPages(getQuestionBanksPage);
}

export function getQuestionBankById(bankId: string): Promise<QuestionBank> {
  return apiRequest<QuestionBank>('/banks/' + bankId);
}

export function createQuestionBank(
  input: QuestionBankInput
): Promise<QuestionBank> {
  return apiRequest<QuestionBank>('/banks', {
    method: 'POST',
    body: input,
  });
}

export function updateQuestionBank(
  bankId: string,
  input: QuestionBankInput
): Promise<QuestionBank> {
  return apiRequest<QuestionBank>('/banks/' + bankId, {
    method: 'PUT',
    body: input,
  });
}

export function deleteQuestionBank(bankId: string): Promise<void> {
  return apiRequest<void>('/banks/' + bankId, {
    method: 'DELETE',
  });
}

export function getBankQuestionsPage(bankId: string, query: ListQuery = {}): Promise<ListPage<BankQuestion>> {
  return apiRequest<ListPage<BankQuestion>>('/banks/' + bankId + '/questions' + listQueryString(query));
}

export function getBankQuestions(bankId: string): Promise<BankQuestion[]> {
  return collectListPages((query) => getBankQuestionsPage(bankId, query));
}

export function createBankQuestion(
  bankId: string,
  input: BankQuestionInput
): Promise<BankQuestion> {
  return apiRequest<BankQuestion>('/banks/' + bankId + '/questions', {
    method: 'POST',
    body: input,
  });
}

export function createBankQuestionsBulk(
  bankId: string,
  questions: BankQuestionInput[]
): Promise<BankQuestion[]> {
  if (questions.length === 0) {
    return Promise.resolve([]);
  }

  return apiRequest<BankQuestion[]>('/banks/' + bankId + '/questions/bulk', {
    method: 'POST',
    body: questions,
  });
}

export function updateBankQuestion(
  bankId: string,
  questionId: string,
  input: BankQuestionInput
): Promise<BankQuestion> {
  return apiRequest<BankQuestion>('/banks/' + bankId + '/questions/' + questionId, {
    method: 'PUT',
    body: input,
  });
}

export function deleteBankQuestion(
  bankId: string,
  questionId: string
): Promise<void> {
  return apiRequest<void>('/banks/' + bankId + '/questions/' + questionId, {
    method: 'DELETE',
  });
}

export type BankQuestionImportError = {
  row: number;
  message: string;
};

export type BankQuestionImportResult = {
  created: BankQuestion[];
  errors: BankQuestionImportError[];
};

export function importBankQuestionsFromExcel(
  bankId: string,
  file: File
): Promise<BankQuestionImportResult> {
  const formData = new FormData();
  formData.append('file', file);
  return apiMultipartRequest<BankQuestionImportResult>(
    '/banks/' + bankId + '/questions/import-excel',
    formData,
    { fallbackMessage: (status) => 'درخواست با خطا مواجه شد (' + status + ')' }
  );
}

export async function downloadBankQuestionsExport(bankId: string): Promise<void> {
  const blob = await apiBlobRequest('/banks/' + bankId + '/questions/export', {
    fallbackMessage: 'خروجی گرفتن از سوال‌ها با خطا مواجه شد',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'خروجی-بانک-سوالات.xlsx';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

// Download with Authorization rather than navigating to an unauthenticated URL.
export async function downloadBankQuestionTemplate(): Promise<void> {
  const blob = await apiBlobRequest('/banks/import-template', {
    fallbackMessage: 'دریافت فایل نمونه با خطا مواجه شد',
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'قالب-ایمپورت-سوالات.xlsx';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
