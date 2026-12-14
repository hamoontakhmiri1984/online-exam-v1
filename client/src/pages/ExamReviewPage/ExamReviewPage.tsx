import PanelBack from '../../components/PanelBack/PanelBack';
import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, XCircle } from 'lucide-react';
import AppLayout from '../../components/AppLayout/AppLayout';
import Spinner from '../../components/Spinner/Spinner';
import { getExamById, type Exam } from '../../api/examApi';
import type { ExamAttempt } from '../../api/examAttemptApi';
import type { Question } from '../../api/questionApi';
import {
  getMyAttemptForReview,
  getQuestionsForAttemptReview,
} from '../../api/examReviewApi';

function ExamReviewPage() {
  const { examId } = useParams<{ examId: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const attemptNumberParam = searchParams.get('attemptNumber');
  const attemptNumber =
    attemptNumberParam && /^[1-9]\d*$/.test(attemptNumberParam)
      ? Number(attemptNumberParam)
      : undefined;

  const [exam, setExam] = useState<Exam | undefined>(undefined);
  const [attempt, setAttempt] = useState<ExamAttempt | undefined>(undefined);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadFailed, setLoadFailed] = useState<boolean>(false);
  const [retryToken, setRetryToken] = useState<number>(0);

  useEffect(() => {
    if (!examId) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setLoadFailed(false);

    Promise.all([
      getExamById(examId),
      getMyAttemptForReview(examId, attemptNumber),
      getQuestionsForAttemptReview(examId, attemptNumber),
    ])
      .then(([examData, attemptData, questionsData]) => {
        if (cancelled) return;
        setExam(examData);
        setAttempt(attemptData);
        setQuestions(questionsData);
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [examId, attemptNumber, retryToken]);

  if (loading) {
    return (
      <AppLayout title="مرور آزمون">
        <Spinner />
      </AppLayout>
    );
  }

  if (loadFailed) {
    return (
      <AppLayout title="مرور آزمون">
        <div className="rounded-2xl bg-white p-8 text-center text-gray-500 shadow-sm dark:bg-gray-900 dark:text-gray-400">
          <p className="mb-4">دریافت اطلاعات مرور با خطا مواجه شد.</p>
          <button
            type="button"
            onClick={() => setRetryToken((token) => token + 1)}
            className="rounded-xl bg-brand-600 px-5 py-2 text-sm font-medium text-white transition hover:bg-brand-700"
          >
            تلاش دوباره
          </button>
        </div>
      </AppLayout>
    );
  }

  if (!exam || !attempt || !attempt.finishedAt) {
    return (
      <AppLayout title="مرور آزمون">
        <div className="rounded-2xl bg-white p-8 text-center text-gray-500 shadow-sm dark:bg-gray-900 dark:text-gray-400">
          نتیجه‌ای برای مرور پیدا نشد.
        </div>
      </AppLayout>
    );
  }

  const canReview =
    exam.allowReview &&
    questions.length > 0 &&
    questions.every((q) =>
      q.type === 'MULTI'
        ? Array.isArray(q.correctOptionIndexes) && q.correctOptionIndexes.length > 0
        : typeof q.correctOptionIndex === 'number',
    );

  if (!canReview) {
    // allowReview alone does not release answers before the shared exam window and grace period end.
    const answerKeyPending = exam.allowReview && questions.length > 0;
    return (
      <AppLayout title={exam.title}>
        <div className="rounded-2xl bg-white p-8 text-center text-gray-500 shadow-sm dark:bg-gray-900 dark:text-gray-400">
          {answerKeyPending
            ? 'پاسخنامه بعد از پایان زمان آزمون برای همه‌ی شرکت‌کنندگان نمایش داده می‌شود. کمی بعد دوباره سر بزن.'
            : 'مرورِ پاسخ‌ها برای این آزمون فعال نیست.'}
        </div>
      </AppLayout>
    );
  }

  const percent = Math.round(
    (attempt.earnedScore / (attempt.totalQuestions || 1)) * 100
  );

  return (
    <AppLayout title={exam.title}>
      <div className="mx-auto max-w-2xl">
        <PanelBack onClick={() => navigate('/my-results')} label="بازگشت به نتایج من" className="mb-6" />

        <div className="mb-6 flex items-center justify-between rounded-2xl bg-white p-6 shadow-sm dark:bg-gray-900">
          <div>
            <h1 className="text-lg font-bold text-gray-900 dark:text-white">
              {exam.title}
            </h1>
            <p className="mt-1 text-xs text-gray-400">
              تلاش شماره {(attempt.attemptNumber ?? attemptNumber ?? 1).toLocaleString('fa-IR')}
            </p>
            <p className="mt-1 text-sm text-gray-400">
              {attempt.earnedScore.toLocaleString('fa-IR', { maximumFractionDigits: 2 })} امتیاز از{' '}
              {attempt.totalQuestions.toLocaleString('fa-IR')} امتیاز ممکن ·{' '}
              {attempt.correctCount.toLocaleString('fa-IR')} پاسخ کاملاً صحیح
            </p>
          </div>
          <span className="rounded-full bg-brand-500/10 px-4 py-1.5 text-sm font-bold text-brand-ink dark:bg-brand-500/15">
            {percent.toLocaleString('fa-IR')}٪
          </span>
        </div>

        <div className="flex flex-col gap-4">
          {questions.map((question, index) => {
            const answer = attempt.answers?.[question.id];
            const selectedIndexes = Array.isArray(answer)
              ? answer
              : typeof answer === 'number'
                ? [answer]
                : [];
            const correctIndexes = new Set(
              question.type === 'MULTI'
                ? question.correctOptionIndexes ?? [question.correctOptionIndex]
                : [question.correctOptionIndex],
            );
            const correctSelectedCount = selectedIndexes.filter((selected) =>
              correctIndexes.has(selected),
            ).length;
            const wasAnswered = selectedIndexes.length > 0;
            const wasCorrect =
              wasAnswered &&
              selectedIndexes.length === correctIndexes.size &&
              correctSelectedCount === correctIndexes.size;
            const wasPartial =
              !wasCorrect &&
              correctSelectedCount > 0 &&
              exam.multiAnswerScoring !== 'ALL_OR_NOTHING';

            return (
              <div
                key={question.id}
                className="rounded-2xl bg-white p-6 shadow-sm dark:bg-gray-900"
              >
                <div className="mb-4 flex items-start justify-between gap-3">
                  <h2 className="text-sm font-bold text-gray-900 dark:text-white">
                    {(index + 1).toLocaleString('fa-IR')}. {question.text}
                  </h2>
                  {wasCorrect ? (
                    <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-success-600 dark:text-success-500">
                      <CheckCircle2 size={14} />
                      کاملاً درست
                    </span>
                  ) : wasPartial ? (
                    <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-accent-600 dark:text-accent-400">
                      <CheckCircle2 size={14} />
                      پاسخ ناقص
                    </span>
                  ) : (
                    <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-danger-600 dark:text-danger-400">
                      <XCircle size={14} />
                      {wasAnswered ? 'غلط' : 'بی‌پاسخ'}
                    </span>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  {question.options.map((option, optIndex) => {
                    const isCorrectOption = correctIndexes.has(optIndex);
                    const isSelectedOption = selectedIndexes.includes(optIndex);

                    let classes =
                      'border-gray-200 text-gray-700 dark:border-gray-700 dark:text-gray-200';
                    if (isCorrectOption) {
                      classes =
                        'border-success-500 bg-success-500/10 text-success-700 dark:text-success-400';
                    } else if (isSelectedOption) {
                      classes =
                        'border-danger-500 bg-danger-500/10 text-danger-700 dark:text-danger-400';
                    }

                    return (
                      <div
                        key={optIndex}
                        className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-sm ${classes}`}
                      >
                        <span>{option}</span>
                        {isCorrectOption && (
                          <CheckCircle2 size={15} className="shrink-0" />
                        )}
                        {isSelectedOption && !isCorrectOption && (
                          <XCircle size={15} className="shrink-0" />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </AppLayout>
  );
}

export default ExamReviewPage;
