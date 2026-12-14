import { ApiError, apiRequest } from '../lib/apiClient';
import { examClientHeaders, type ExamAttempt } from './examAttemptApi';
import type { Question } from './questionApi';

function attemptQuery(attemptNumber?: number): string {
  if (attemptNumber === undefined) return '';
  const params = new URLSearchParams({ attemptNumber: String(attemptNumber) });
  return `?${params.toString()}`;
}

// Fetch the exact numbered run; omitting the number keeps legacy links on latest.
export async function getMyAttemptForReview(
  examId: string,
  attemptNumber?: number,
): Promise<ExamAttempt | undefined> {
  try {
    return await apiRequest<ExamAttempt>(
      `/exams/${examId}/attempts/me${attemptQuery(attemptNumber)}`,
      { headers: examClientHeaders(examId) },
    );
  } catch (error) {
    if (
      error instanceof ApiError &&
      (error.status === 403 || error.status === 404)
    ) {
      return undefined;
    }
    throw error;
  }
}

// The question endpoint uses the same attempt number to select its shuffle seed.
export function getQuestionsForAttemptReview(
  examId: string,
  attemptNumber?: number,
): Promise<Question[]> {
  return apiRequest<Question[]>(
    `/exams/${examId}/questions${attemptQuery(attemptNumber)}`,
  );
}
