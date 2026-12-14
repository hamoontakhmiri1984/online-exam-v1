import { useEffect, useState } from 'react';
import {
  CalendarDays,
  ClipboardCheck,
  Save,
  ShieldCheck,
  SquarePen,
  UsersRound,
  X,
} from 'lucide-react';
import Modal from '../../../components/Modal/Modal';
import { DURATION_PRESETS } from '../../../hooks/useExamFormModal';
import CategorySelect from '../../../components/CategorySelect/CategorySelect';
import PersianDatePicker from '../../../components/PersianDatePicker/PersianDatePicker';
import TimePicker from '../../../components/TimePicker/TimePicker';
import UiSelect from '../../../components/UiSelect';
import type { Group } from '../../../api/groupApi';
import type { AttemptResultPolicy, MultiAnswerScoring } from '../../../api/examApi';

type ExamFormModalProps = {
  isOpen: boolean;
  isEditing: boolean;
  isSubmitting?: boolean;
  title: string;
  onTitleChange: (value: string) => void;
  category: string;
  onCategoryChange: (value: string) => void;
  scheduledDate: string;
  onScheduledDateChange: (value: string) => void;
  scheduledTime: string;
  onScheduledTimeChange: (value: string) => void;
  durationMinutes: number;
  onDurationChange: (value: number) => void;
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
  availableGroups: Group[];
  groupIds: string[];
  validationError?: string | null;
  saveError?: string | null;
  onToggleGroup: (id: string) => void;
  onSubmit: (event: React.FormEvent) => void;
  onClose: () => void;
};

const labelClassName =
  'mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300';

const fieldClassName =
  'min-h-10 w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 hover:border-brand-200 focus:border-brand-400 focus:ring-2 focus:ring-brand-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-brand-400 dark:focus:ring-slate-700';

const panelClassName =
  'min-w-0 rounded-2xl border border-slate-200 bg-white/80 p-3 dark:border-slate-700 dark:bg-gray-900 sm:p-3.5';

function ExamFormModal({
  isOpen,
  isEditing,
  isSubmitting = false,
  title,
  onTitleChange,
  category,
  onCategoryChange,
  scheduledDate,
  onScheduledDateChange,
  scheduledTime,
  onScheduledTimeChange,
  durationMinutes,
  onDurationChange,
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
  availableGroups,
  groupIds,
  validationError,
  saveError,
  onToggleGroup,
  onSubmit,
  onClose,
}: ExamFormModalProps) {
  const [attempted, setAttempted] = useState(false);
  const [showCustomDuration, setShowCustomDuration] = useState(
    !DURATION_PRESETS.includes(durationMinutes),
  );

  useEffect(() => {
    if (!isOpen) {
      setAttempted(false);
      setShowCustomDuration(false);
      return;
    }
    setShowCustomDuration(!DURATION_PRESETS.includes(durationMinutes));
  }, [isOpen, durationMinutes]);

  const showErrors = attempted || Boolean(validationError);
  const titleError = showErrors && title.trim().length < 2;
  const categoryError = showErrors && !category.trim();
  const dateError = showErrors && !scheduledDate;
  const timeError = showErrors && !scheduledTime;
  const durationError =
    showErrors &&
    (!Number.isFinite(durationMinutes) || durationMinutes <= 0);
  const groupsError = showErrors && groupIds.length === 0;
  const hasInlineFieldErrors =
    titleError || categoryError || dateError || timeError || durationError || groupsError;

  const heading = isEditing ? 'ویرایش آزمون' : 'آزمون جدید';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      extraWide
      extraTall
      tall
      scrollBody
      hideCloseButton
      label={heading}
    >
      <div dir="rtl" className="relative flex h-full min-h-0 flex-col">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 h-20 rounded-2xl bg-brand-50 opacity-70"
          style={{ width: '68%', clipPath: 'ellipse(78% 72% at 18% 0%)' }}
        />

        <div
          className="absolute top-3 z-10 rounded-full ui-primary-gradient px-9 py-2.5 text-sm font-bold text-white shadow-md shadow-brand-600/25 ring-4 ring-white/80 dark:ring-gray-900/80"
          style={{ left: '50%', transform: 'translateX(-50%)' }}
        >
          {heading}
        </div>

        <header className="relative mb-3 flex shrink-0 items-center justify-between gap-3 border-b border-brand-200 pb-3 pt-16 dark:border-slate-700">
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-brand-200 bg-white/80 text-slate-500 transition hover:bg-brand-50 hover:text-brand-ink focus-visible:outline-2 focus-visible:outline-brand-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <X size={17} />
            </button>
            <span className="grid h-11 w-11 place-items-center rounded-full bg-brand-50 text-brand-ink shadow-sm dark:bg-slate-800 dark:text-brand-300">
              <ClipboardCheck size={23} />
            </span>
          </div>

          <div className="flex min-w-0 items-center gap-2 text-right">
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {heading}
              </h2>
              <p className="mt-0.5 text-[11px] leading-5 text-slate-500 dark:text-slate-400">
                تنظیمات آزمون و مشخصات آن را ویرایش کنید.
              </p>
            </div>
            <SquarePen size={23} className="shrink-0 text-brand-ink dark:text-brand-300" />
          </div>
        </header>

        <form
          onSubmit={(event) => {
            setAttempted(true);
            onSubmit(event);
          }}
          className="flex min-h-0 flex-1 flex-col"
          noValidate
        >
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 pb-2 pt-1">
            {((validationError && !hasInlineFieldErrors) || saveError) && (
              <div className="mb-2 space-y-1.5">
                {validationError && !hasInlineFieldErrors && (
                  <p role="alert" className="form-inline-error">
                    {validationError}
                  </p>
                )}
                {saveError && (
                  <p role="alert" className="form-inline-error">
                    {saveError}
                  </p>
                )}
              </div>
            )}

            <div className="grid min-w-0 grid-cols-1 items-stretch gap-2.5 lg:grid-cols-2">
              <section
                aria-labelledby="exam-core-heading"
                className={`${panelClassName} h-full space-y-2.5`}
              >
                <div className="flex items-center justify-end gap-2 border-b border-slate-100 pb-2 dark:border-slate-700">
                  <h3 id="exam-core-heading" className="text-sm font-bold text-slate-800 dark:text-white">
                    مشخصات و زمان‌بندی
                  </h3>
                  <CalendarDays size={18} className="shrink-0 text-brand-ink dark:text-brand-300" />
                </div>

                <div className="grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="min-w-0">
                    <label htmlFor="exam-title" className={labelClassName}>
                      نام آزمون
                    </label>
                    <input
                      id="exam-title"
                      value={title}
                      aria-invalid={titleError}
                      onChange={(event) => onTitleChange(event.target.value)}
                      className={`${fieldClassName} ${titleError ? '!border-rose-500 focus:!ring-rose-100' : ''}`}
                      placeholder="مثلاً: مبانی جاوااسکریپت"
                    />
                    {titleError && (
                      <p role="alert" className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-300">
                        {title.trim()
                          ? 'عنوان آزمون باید حداقل ۲ حرف باشد.'
                          : 'عنوان آزمون الزامی است.'}
                      </p>
                    )}
                  </div>

                  <div className={`min-w-0 [&>div>label]:!text-xs [&>div>label]:!font-semibold [&>div>label]:!text-slate-600 dark:[&>div>label]:!text-slate-300 ${categoryError ? '[&_.ui-select-trigger]:!border-rose-500' : ''}`}>
                    <CategorySelect
                      label="دسته‌بندی"
                      value={category}
                      invalid={categoryError}
                      errorId="exam-category-error"
                      onChange={onCategoryChange}
                    />
                    {categoryError && (
                      <p id="exam-category-error" role="alert" className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-300">
                        دسته‌بندی آزمون را انتخاب کنید.
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="min-w-0">
                    <label className={labelClassName}>تاریخ برگزاری</label>
                    <div className={dateError ? '[&_button:first-of-type]:!border-rose-500' : ''}>
                      <PersianDatePicker
                        value={scheduledDate}
                        onChange={onScheduledDateChange}
                      />
                    </div>
                    {dateError && (
                      <p role="alert" className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-300">
                        تاریخ برگزاری الزامی است.
                      </p>
                    )}
                  </div>

                  <div className="min-w-0">
                    <p className={labelClassName}>ساعت برگزاری</p>
                    <TimePicker
                      value={scheduledTime}
                      onChange={onScheduledTimeChange}
                      invalid={timeError}
                    />
                    {timeError && (
                      <p role="alert" className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-300">
                        ساعت برگزاری الزامی است.
                      </p>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-brand-200 bg-brand-50 p-2.5 dark:border-slate-700 dark:bg-slate-800">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className={labelClassName}>مدت آزمون (دقیقه)</span>
                    <button
                      type="button"
                      onClick={() => setShowCustomDuration((value) => !value)}
                      aria-pressed={showCustomDuration}
                      className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${showCustomDuration
                        ? 'ui-primary-gradient text-white'
                        : 'text-brand-ink hover:bg-brand-100 dark:text-brand-300 dark:hover:bg-slate-700'
                      }`}
                    >
                      مدت دلخواه
                    </button>
                  </div>

                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    {DURATION_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          onDurationChange(preset);
                          setShowCustomDuration(false);
                        }}
                        aria-pressed={durationMinutes === preset && !showCustomDuration}
                        className={`min-h-10 min-w-0 flex-1 rounded-full px-3 text-xs font-semibold transition ${durationMinutes === preset && !showCustomDuration
                          ? 'ui-primary-gradient text-white shadow-sm shadow-brand-600/20'
                          : 'border border-slate-200 bg-white text-slate-600 hover:border-brand-200 hover:bg-brand-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-700'
                        }`}
                      >
                        {preset.toLocaleString('fa-IR')}
                      </button>
                    ))}

                    {showCustomDuration && (
                      <input
                        id="exam-duration"
                        type="number"
                        min={1}
                        aria-invalid={durationError}
                        aria-label="مدت آزمون به دقیقه"
                        value={durationMinutes}
                        onChange={(event) => onDurationChange(Number(event.target.value))}
                        className={`${fieldClassName} min-h-9 w-20 flex-none bg-white text-center tabular-nums dark:bg-slate-900 ${durationError ? '!border-rose-500' : ''}`}
                      />
                    )}
                  </div>

                  {durationError && (
                    <p role="alert" className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-300">
                      مدت آزمون باید بیشتر از صفر باشد.
                    </p>
                  )}
                </div>
              </section>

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
            </div>

            <section aria-labelledby="exam-groups-heading" className="mt-2.5 min-w-0">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 id="exam-groups-heading" className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-white">
                    گروه‌های مجاز به دیدن آزمون
                    <UsersRound size={17} className="shrink-0 text-brand-ink dark:text-brand-300" />
                  </h3>
                  <p className="mt-0.5 text-[10px] leading-4 text-slate-500 dark:text-slate-400">
                    فقط گروه‌های انتخاب‌شده می‌توانند آزمون را مشاهده کنند.
                  </p>
                </div>
                {availableGroups.length > 0 && (
                  <span className="text-[10px] text-slate-400 dark:text-slate-500">
                    {groupIds.length.toLocaleString('fa-IR')} از {availableGroups.length.toLocaleString('fa-IR')} گروه
                  </span>
                )}
              </div>

              {groupsError && (
                <p role="alert" className="mb-2 text-xs font-semibold text-rose-600 dark:text-rose-300">
                  حداقل یک گروه را انتخاب کنید.
                </p>
              )}

              {availableGroups.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 px-3 py-3 text-center text-xs text-slate-400 dark:border-slate-700">
                  هنوز هیچ گروهی نساخته‌اید؛ ابتدا از صفحه گروه‌ها یک گروه بسازید.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {availableGroups.map((group) => {
                    const checked = groupIds.includes(group.id);
                    return (
                      <label
                        key={group.id}
                        className={`flex min-w-0 min-h-10 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs transition-colors ${checked
                          ? 'border-brand-300 bg-brand-50 text-brand-ink dark:border-slate-700 dark:bg-slate-800 dark:text-brand-200'
                          : 'border-slate-200 bg-white/80 text-slate-600 hover:border-brand-200 hover:bg-brand-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:bg-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggleGroup(group.id)}
                          className="h-4 w-4 shrink-0 rounded  focus-visible:outline-2 focus-visible:outline-brand-400"
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {group.name}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          <footer className="ui-equal-actions shrink-0 border-t border-slate-100 bg-white/95 pt-2.5 dark:border-slate-800 dark:bg-gray-900/95">
            <button
              type="submit"
              disabled={isSubmitting}
              className="ui-primary-gradient inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-6 text-sm font-bold text-white shadow-sm shadow-brand-600/20 transition hover:shadow-md disabled:cursor-wait disabled:opacity-60"
            >
              <Save size={16} />
              {isSubmitting
                ? 'در حال ذخیره…'
                : isEditing
                  ? 'ذخیره تغییرات'
                  : 'افزودن آزمون'}
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="min-h-10 rounded-xl border border-slate-200 px-5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              انصراف
            </button>
          </footer>
        </form>
      </div>
    </Modal>
  );
}

export default ExamFormModal;
