import { ShieldCheck } from 'lucide-react';
import UiSelect from '../../../components/UiSelect';
import type { AttemptResultPolicy, MultiAnswerScoring } from '../../../api/examApi';
import { labelClassName, panelClassName } from './examFormModal.styles';

type ExamFormRulesSectionProps = {
  allowReview: boolean;
  onAllowReviewChange: () => void;
  multiAnswerScoring: MultiAnswerScoring;
  onMultiAnswerScoringChange: (value: MultiAnswerScoring) => void;
  negativeMarkingPenalty: number;
  onNegativeMarkingPenaltyChange: (value: number) => void;
  maxAttempts: number;
  onMaxAttemptsChange: (value: number) => void;
  attemptResultPolicy: AttemptResultPolicy;
  onAttemptResultPolicyChange: (value: AttemptResultPolicy) => void;
};

export default function ExamFormRulesSection({
  allowReview,
  onAllowReviewChange,
  multiAnswerScoring,
  onMultiAnswerScoringChange,
  negativeMarkingPenalty,
  onNegativeMarkingPenaltyChange,
  maxAttempts,
  onMaxAttemptsChange,
  attemptResultPolicy,
  onAttemptResultPolicyChange,
}: ExamFormRulesSectionProps) {
  return (
    <section
                aria-labelledby="exam-rules-heading"
                className={`${panelClassName} h-full space-y-2.5`}
              >
                <div className="flex items-center justify-end gap-2 border-b border-slate-100 pb-2 dark:border-slate-700">
                  <h3 id="exam-rules-heading" className="text-sm font-bold text-slate-800 dark:text-white">
                    قوانین آزمون
                  </h3>
                  <ShieldCheck size={18} className="shrink-0 text-brand-ink dark:text-brand-300" />
                </div>

                <div className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50 px-3 py-2.5 dark:border-slate-700 dark:bg-slate-800">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      اجازه مرور پاسخ‌ها
                    </p>
                    <p className="mt-1 text-[10px] leading-4 text-slate-500 dark:text-slate-400">
                      دانشجو می‌تواند قبل از ثبت نهایی به سؤال‌های قبلی برگردد.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={allowReview}
                    aria-label="اجازه مرور قبل از ثبت نهایی"
                    onClick={onAllowReviewChange}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-400 ${allowReview
                      ? 'bg-brand-500'
                      : 'bg-slate-300 dark:bg-slate-600'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-all duration-200 ${allowReview ? 'left-[22px]' : 'left-0.5'}`}
                    />
                  </button>
                </div>

                <div className="grid min-w-0 grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-700 dark:bg-slate-800/40 lg:grid-cols-2">
                  <div className="min-w-0">
                    <label htmlFor="multi-answer-scoring" className={labelClassName}>
                      روش نمره‌دهی سؤال‌های چندپاسخی
                    </label>
                    <UiSelect
                      id="multi-answer-scoring"
                      aria-label="روش نمره‌دهی سؤال‌های چندپاسخی"
                      value={multiAnswerScoring}
                      onChange={(event) => onMultiAnswerScoringChange(event.target.value as MultiAnswerScoring)}
                      className="w-full"
                    >
                      <option value="ALL_OR_NOTHING">همه یا هیچ</option>
                      <option value="PARTIAL_CREDIT">نمره نسبی، بدون جریمه</option>
                      <option value="PARTIAL_WITH_PENALTY">نمره نسبی همراه جریمه گزینه غلط</option>
                    </UiSelect>
                    <p className="mt-1 text-[10px] leading-4 text-slate-500 dark:text-slate-400">
                      {multiAnswerScoring === 'ALL_OR_NOTHING'
                        ? 'فقط انتخاب دقیق همه گزینه‌های درست امتیاز کامل دارد.'
                        : multiAnswerScoring === 'PARTIAL_CREDIT'
                          ? 'گزینه‌های درست امتیاز نسبی می‌گیرند؛ گزینه غلط جریمه ندارد.'
                          : 'گزینه‌های درست امتیاز نسبی دارند و انتخاب گزینه غلط از امتیاز کم می‌کند.'}
                    </p>
                  </div>

                  <div className="min-w-0">
                    <label htmlFor="negative-marking" className={labelClassName}>
                      جریمه پاسخ اشتباه
                    </label>
                    <UiSelect
                      id="negative-marking"
                      aria-label="ضریب جریمه پاسخ اشتباه"
                      value={String(negativeMarkingPenalty)}
                      onChange={(event) => onNegativeMarkingPenaltyChange(Number(event.target.value))}
                      className="w-full"
                    >
                      <option value="0">بدون نمره منفی</option>
                      <option value="0.25">یک‌چهارم امتیاز سؤال</option>
                      <option value="0.3333">یک‌سوم امتیاز سؤال</option>
                      <option value="0.5">نصف امتیاز سؤال</option>
                      <option value="1">کل امتیاز سؤال</option>
                    </UiSelect>
                    <p className="mt-1 text-[10px] leading-4 text-slate-500 dark:text-slate-400">
                      پاسخ بدون انتخاب جریمه ندارد.
                    </p>
                  </div>

                  <div className="min-w-0">
                    <label htmlFor="exam-max-attempts" className={labelClassName}>
                      تعداد دفعات مجاز شرکت
                    </label>
                    <UiSelect
                      id="exam-max-attempts"
                      aria-label="تعداد دفعات مجاز شرکت در آزمون"
                      value={String(maxAttempts)}
                      onChange={(event) => onMaxAttemptsChange(Number(event.target.value))}
                      className="w-full"
                    >
                      {Array.from({ length: 10 }, (_, index) => index + 1).map((count) => (
                        <option key={count} value={count}>
                          {count.toLocaleString('fa-IR')} {count === 1 ? 'بار' : 'بار'}
                        </option>
                      ))}
                    </UiSelect>
                    <p className="mt-1 text-[10px] leading-4 text-slate-500 dark:text-slate-400">
                      برای هر دانشجو حداکثر ۱۰ تلاش قابل تعریف است.
                    </p>
                  </div>

                  <div className="min-w-0">
                    <label htmlFor="exam-attempt-result-policy" className={labelClassName}>
                      روش محاسبه نمره نهایی
                    </label>
                    <UiSelect
                      id="exam-attempt-result-policy"
                      aria-label="روش محاسبه نمره نهایی تلاش‌ها"
                      value={attemptResultPolicy}
                      onChange={(event) => onAttemptResultPolicyChange(event.target.value as AttemptResultPolicy)}
                      className="w-full"
                    >
                      <option value="HIGHEST">بالاترین نمره</option>
                      <option value="LATEST">آخرین تلاش</option>
                      <option value="AVERAGE">میانگین تلاش‌ها</option>
                    </UiSelect>
                    <p className="mt-1 text-[10px] leading-4 text-slate-500 dark:text-slate-400">
                      این قاعده برای نتیجه نهایی دانشجو استفاده می‌شود.
                    </p>
                  </div>
                </div>
              </section>
  );
}
