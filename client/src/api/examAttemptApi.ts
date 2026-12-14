import { apiRequest, ApiError } from '../lib/apiClient';


const ephemeralClients = new Map<string, string>();

// This identifier is scoped to one browser tab and one exam, persists across
// refreshes, and is checked atomically against a Redis lease by the API.
export function examClientHeaders(examId: string): Record<string, string> {
  const key = `exam-client:v1:${examId}`;
  let id = ephemeralClients.get(key);
  try {
    if (typeof window !== 'undefined') {
      id = window.sessionStorage.getItem(key) ?? id;
      if (!id) {
        id = crypto.randomUUID();
        window.sessionStorage.setItem(key, id);
      }
    }
  } catch {
    // Private browsing may deny storage; keep a tab-scoped memory fallback.
  }
  if (!id) id = crypto.randomUUID();
  ephemeralClients.set(key, id);
  return { 'X-Exam-Client': id };
}

export type AttemptResultSummary = {
  policy: 'HIGHEST' | 'LATEST' | 'AVERAGE';
  attemptCount: number;
  selectedAttemptNumber: number | null;
  earnedScore: number;
  totalQuestions: number;
  percentage: number;
};

export type ExamAttempt = {
  id: string;
  examId: string;
  studentId: string;
  attemptNumber?: number;
  resultSummary?: AttemptResultSummary | null;
  // Answers are omitted from finished attempts when review is disabled.
  answers: Record<string, number | number[]>;
  // Resume autosave revisions from the last value stored by the server.
  answersRevision?: number;
  correctCount: number;
  earnedScore: number;
  totalQuestions: number;
  startedAt: string; // Null means the attempt is still active.
  finishedAt: string | null;
  expiresAt: string; // The server deadline is authoritative.
  endedByTimeout: boolean;
  tabSwitchCount?: number;
  tabSwitches?: string[];
  fullscreenExitCount?: number;
  fullscreenExits?: string[];
  windowBlurCount?: number;
  windowBlurs?: string[];
  copyAttemptCount?: number;
  copyAttempts?: string[];
  pasteAttemptCount?: number;
  pasteAttempts?: string[];
};

// Narrow completed attempts for reports and averages.
export type FinishedExamAttempt = ExamAttempt & { finishedAt: string };

export type DashboardSummary = {
  completedAttemptCount: number;
  averageScorePercent: number;
  participantsByExam: { examId: string; participants: number }[];
  monthlyProgress: { month: string; averageScore: number }[];
};

export function getDashboardSummary(): Promise<DashboardSummary> {
  return apiRequest<DashboardSummary>('/exams/dashboard-attempts');
}

export function isFinishedAttempt(
  attempt: ExamAttempt
): attempt is FinishedExamAttempt {
  return attempt.finishedAt !== null;
}

export type StartedAttempt = {
  startedAt: string;
  expiresAt: string;
  // Server time aligns the countdown independently of the device clock.
  serverNow: string;
};

export function startAttempt(examId: string): Promise<StartedAttempt> {
  return apiRequest<StartedAttempt>(`/exams/${examId}/attempts/start`, {
    method: 'POST',
    headers: examClientHeaders(examId),
  });
}

// A rejected stale write returns the latest stored revision.
export type AutosaveResult = { saved: boolean; revision: number };

// Autosave revisions must increase; grading happens only on finish.
export function autosaveAnswers(
  examId: string,
  answers: Record<string, number | number[]>,
  revision: number
): Promise<AutosaveResult> {
  return apiRequest<AutosaveResult>(`/exams/${examId}/attempts/answers`, {
    method: 'PATCH',
    body: { answers, revision },
    headers: examClientHeaders(examId),
  });
}

export function finishAttempt(
  examId: string,
  answers: Record<string, number | number[]>
): Promise<ExamAttempt> {
  return apiRequest<ExamAttempt>(`/exams/${examId}/attempts/finish`, {
    method: 'POST',
    body: { answers },
    headers: examClientHeaders(examId),
  });
}

export function recordAttemptEvent(
  examId: string,
  type:
    | 'TAB_HIDDEN'
    | 'FULLSCREEN_EXIT'
    | 'WINDOW_BLUR'
    | 'COPY_ATTEMPT'
    | 'PASTE_ATTEMPT',
): Promise<{ recorded: boolean }> {
  return apiRequest<{ recorded: boolean }>(`/exams/${examId}/attempts/events`, {
    method: 'POST',
    body: { type },
    headers: examClientHeaders(examId),
    keepalive: true,
  });
}

export function getAttemptsByExam(examId: string): Promise<ExamAttempt[]> {
  return apiRequest<ExamAttempt[]>(`/exams/${examId}/attempts`);
}

export type ExamAttemptAudit = ExamAttempt & {
  student: { id: string; name: string | null; username: string | null };
  tabSwitchCount: number;
  tabSwitches: string[];
  fullscreenExitCount: number;
  fullscreenExits: string[];
  windowBlurCount: number;
  windowBlurs: string[];
  copyAttemptCount: number;
  copyAttempts: string[];
  pasteAttemptCount: number;
  pasteAttempts: string[];
};

export type ExamAttemptAuditPage = {
  items: ExamAttemptAudit[];
  total: number;
  page: number;
  pageSize: number;
};

export function getExamAttemptAudit(
  examId: string,
  page = 1,
  pageSize = 20,
): Promise<ExamAttemptAuditPage> {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  });
  return apiRequest<ExamAttemptAuditPage>(
    `/exams/${examId}/attempts/audit?${params.toString()}`,
  );
}

// Ignore inaccessible exams, but propagate infrastructure errors.
export async function getAttemptsForExams(
  examIds: string[]
): Promise<ExamAttempt[]> {
  const results = await Promise.all(
    examIds.map((examId) =>
      getAttemptsByExam(examId).catch((err) => {
        if (
          err instanceof ApiError &&
          (err.status === 403 || err.status === 404)
        ) {
          return [] as ExamAttempt[];
        }
        throw err;
      })
    )
  );
  return results.flat();
}

export async function getMyAttempt(
  examId: string
): Promise<ExamAttempt | undefined> {
  try {
    return await apiRequest<ExamAttempt>(`/exams/${examId}/attempts/me`, { headers: examClientHeaders(examId) });
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 403)) {
      return undefined;
    }
    throw err;
  }
}

export async function getMyAttemptsForExams(
  examIds: string[]
): Promise<ExamAttempt[]> {
  const results = await Promise.all(examIds.map((id) => getMyAttempt(id)));
  return results.filter((a): a is ExamAttempt => a !== undefined);
}

export type FinishedAttemptWithExam = Omit<
  FinishedExamAttempt,
  'answers' | 'answersRevision'
> & {
  exam: {
    id: string;
    title: string;
    allowReview: boolean;
  };
};

// History remains available independently of current group membership.
export function getMyResultsHistory(): Promise<FinishedAttemptWithExam[]> {
  return apiRequest<FinishedAttemptWithExam[]>('/attempts/me');
}
