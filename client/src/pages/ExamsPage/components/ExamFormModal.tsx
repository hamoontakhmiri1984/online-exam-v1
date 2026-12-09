import { useEffect, useState } from 'react';
import { CalendarClock, Clock, Save, UsersRound, X } from 'lucide-react';
import Modal from '../../../components/Modal/Modal';
import { DURATION_PRESETS } from '../../../hooks/useExamFormModal';
import CategorySelect from '../../../components/CategorySelect/CategorySelect';
import PersianDatePicker from '../../../components/PersianDatePicker/PersianDatePicker';
import TimePicker from '../../../components/TimePicker/TimePicker';
import UiSelect from '../../../components/UiSelect';
import type { Group } from '../../../api/groupApi';
import type { MultiAnswerScoring } from '../../../api/examApi';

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
  'min-h-10 w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 hover:border-violet-200 focus:border-violet-400 focus:ring-2 focus:ring-violet-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-violet-400 dark:focus:ring-violet-500/10';

const sectionClassName =
  'min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-gray-900 sm:p-4';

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
  availableGroups,
  groupIds,
  validationError,
  saveError,
  onToggleGroup,
  onSubmit,
  onClose,
}: ExamFormModalProps) {
  const [attempted, setAttempted] = useState(false);

  useEffect(() => {
    if (!isOpen) setAttempted(false);
  }, [isOpen]);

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

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      extraWide
      extraTall
      tall
      scrollBody
      hideCloseButton
      label={isEditing ? 'ویرایش آزمون' : 'آزمون جدید'}
    >
      <div dir="rtl" className="flex h-full min-h-0 flex-col">
        <header className="mb-3 flex shrink-0 items-center justify-between gap-3 border-b border-violet-100 pb-3 dark:border-violet-400/15">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">
              <CalendarClock size={20} />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {isEditing ? 'ویرایش آزمون' : 'آزمون جدید'}
              </h2>
              <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-slate-400">
                مشخصات، قوانین نمره‌دهی و گروه‌های مجاز را در همین صفحه تنظیم کنید.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-violet-200/60 text-slate-400 outline-none transition hover:bg-violet-50 hover:text-brand-ink focus-visible:ring-2 focus-visible:ring-violet-400 dark:border-violet-400/20 dark:hover:bg-violet-500/10"
          >
            <X size={18} />
          </button>
        </header>

        <form
          onSubmit={(event) => {
            setAttempted(true);
            onSubmit(event);
          }}
          className="flex min-h-0 flex-1 flex-col"
          noValidate
        >
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 pb-3 pt-1">
            {((validationError && !hasInlineFieldErrors) || saveError) && (
              <div className="mb-3 space-y-1.5">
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

            <div className="grid min-w-0 grid-cols-1 items-start gap-3 lg:grid-cols-2">
              <section
                aria-labelledby="exam-core-heading"
                className={`${sectionClassName} space-y-3 bg-slate-50/70 dark:bg-slate-800/25`}
              >
                <div className="flex items-start gap-3 border-b border-slate-200 pb-2.5 dark:border-slate-700">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-violet-100 text-xs font-bold text-violet-700 dark:bg-violet-500/15 dark:text-violet-200">
                    ۱
                  </span>
                  <div className="min-w-0">
                    <h3 id="exam-core-heading" className="text-sm font-bold text-slate-800 dark:text-white">
                      مشخصات و زمان‌بندی
                    </h3>
                    <p className="mt-0.5 text-[11px] leading-5 text-slate-500 dark:text-slate-400">
                      عنوان آزمون و زمان برگزاری آن
                    </p>
                  </div>
                </div>

                <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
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

                <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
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
                    <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                      مثال: ۱۴:۳۰
                    </p>
                    {timeError && (
                      <p role="alert" className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-300">
                        ساعت برگزاری الزامی است.
                      </p>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900/70">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                    <div className="w-full min-w-0 sm:max-w-36">
                      <label htmlFor="exam-duration" className={labelClassName}>
                        مدت آزمون <span className="font-normal text-slate-400">(دقیقه)</span>
                      </label>
                      <div className="relative">
                        <Clock
                          size={15}
                          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                        />
                        <input
                          id="exam-duration"
                          type="number"
                          min={1}
                          aria-invalid={durationError}
                          value={durationMinutes}
                          onChange={(event) => onDurationChange(Number(event.target.value))}
                          className={`${fieldClassName} bg-slate-50 pr-9 text-center tabular-nums dark:bg-slate-800 ${durationError ? '!border-rose-500' : ''}`}
                          placeholder="۳۰"
                        />
                      </div>
                    </div>

                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 sm:justify-end">
                      {DURATION_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => onDurationChange(preset)}
                          aria-pressed={durationMinutes === preset}
                          className={`min-h-8 rounded-full px-2.5 text-xs font-semibold transition ${durationMinutes === preset
                            ? 'bg-violet-600 text-white shadow-sm shadow-violet-600/20'
                            : 'border border-slate-200 bg-white text-slate-500 hover:border-violet-200 hover:bg-violet-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-violet-500/10'
                          }`}
                        >
                          {preset.toLocaleString('fa-IR')} دقیقه
                        </button>
                      ))}
                    </div>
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
                className={`${sectionClassName} space-y-3`}
              >
                <div className="flex items-start gap-3 border-b border-slate-200 pb-2.5 dark:border-slate-700">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-violet-100 text-xs font-bold text-violet-700 dark:bg-violet-500/15 dark:text-violet-200">
                    ۲
                  </span>
                  <div className="min-w-0">
                    <h3 id="exam-rules-heading" className="text-sm font-bold text-slate-800 dark:text-white">
                      قوانین آزمون
                    </h3>
                    <p className="mt-0.5 text-[11px] leading-5 text-slate-500 dark:text-slate-400">
                      رفتار آزمون و شیوه محاسبه نمره
                    </p>
                  </div>
                </div>

                <div className="flex min-w-0 items-center justify-between gap-4 rounded-xl border border-violet-100 bg-violet-50/70 px-3 py-3 dark:border-violet-400/15 dark:bg-violet-500/[0.06]">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      اجازه مرور پاسخ‌ها
                    </p>
                    <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">
                      دانشجو می‌تواند پیش از ثبت نهایی، به سؤال‌های قبلی برگردد.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={allowReview}
                    aria-label="اجازه مرور قبل از ثبت نهایی"
                    onClick={onAllowReviewChange}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500 ${allowReview
                      ? 'bg-violet-600'
                      : 'bg-slate-300 dark:bg-slate-600'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-all duration-200 ${allowReview ? 'left-[22px]' : 'left-0.5'}`}
                    />
                  </button>
                </div>

                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-800/40">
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
                    <p className="mt-1.5 text-xs leading-5 text-slate-500 dark:text-slate-400">
                      {multiAnswerScoring === 'ALL_OR_NOTHING'
                        ? 'فقط انتخاب دقیق همه گزینه‌های درست امتیاز کامل دارد.'
                        : multiAnswerScoring === 'PARTIAL_CREDIT'
                          ? 'گزینه‌های درست امتیاز نسبی می‌گیرند؛ گزینه غلط جریمه ندارد.'
                          : 'گزینه‌های درست امتیاز نسبی دارند و انتخاب گزینه غلط از امتیاز کم می‌کند.'}
                    </p>
                  </div>

                  <div className="min-w-0">
                    <label htmlFor="negative-marking" className={labelClassName}>
                      ضریب جریمه پاسخ اشتباه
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
                    <p className="mt-1.5 text-xs leading-5 text-slate-500 dark:text-slate-400">
                      پاسخ بدون انتخاب جریمه ندارد؛ این ضریب فقط برای پاسخ اشتباه است.
                    </p>
                  </div>
                </div>
              </section>

              <section
                aria-labelledby="exam-groups-heading"
                className={`${sectionClassName} lg:col-span-2`}
              >
                <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-violet-100 text-xs font-bold text-violet-700 dark:bg-violet-500/15 dark:text-violet-200">
                        ۳
                      </span>
                      <h3 id="exam-groups-heading" className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-white">
                        <UsersRound size={16} className="shrink-0 text-violet-500" />
                        گروه‌های مجاز به دیدن آزمون
                      </h3>
                    </div>
                    <p className="mt-1 text-[11px] leading-5 text-slate-500 dark:text-slate-400">
                      فقط دانشجویان گروه‌های انتخاب‌شده اجازه مشاهده و شرکت در آزمون را دارند.
                    </p>
                  </div>
                  {availableGroups.length > 0 && (
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                      {groupIds.length.toLocaleString('fa-IR')} از {availableGroups.length.toLocaleString('fa-IR')} گروه انتخاب شده
                    </span>
                  )}
                </div>

                {groupsError && (
                  <p role="alert" className="mb-2 text-xs font-semibold text-rose-600 dark:text-rose-300">
                    حداقل یک گروه را انتخاب کنید.
                  </p>
                )}

                {availableGroups.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-400 dark:border-slate-700">
                    هنوز هیچ گروهی نساخته‌اید؛ ابتدا از صفحه گروه‌ها یک گروه بسازید.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
                    {availableGroups.map((group) => {
                      const checked = groupIds.includes(group.id);
                      return (
                        <label
                          key={group.id}
                          className={`flex min-w-0 min-h-10 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm transition-colors ${checked
                            ? 'border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-400/40 dark:bg-violet-500/10 dark:text-violet-100'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-violet-200 hover:bg-violet-50/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-violet-400/40 dark:hover:bg-violet-500/10'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => onToggleGroup(group.id)}
                            className="h-4 w-4 shrink-0 rounded accent-violet-600 focus-visible:outline-2 focus-visible:outline-violet-500"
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
          </div>

          <footer className="ui-equal-actions shrink-0 border-t border-slate-100 bg-white/95 pt-3 dark:border-slate-800 dark:bg-gray-900/95">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-violet-200 px-4 text-sm font-semibold text-brand-ink transition hover:bg-violet-50 disabled:opacity-50 dark:border-violet-400/25 dark:text-slate-200 dark:hover:bg-violet-500/10"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="ui-primary-gradient inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold text-white disabled:cursor-wait disabled:opacity-50"
            >
              <Save size={16} />
              {isSubmitting
                ? 'در حال ذخیره…'
                : isEditing
                  ? 'ذخیره تغییرات'
                  : 'افزودن آزمون'}
            </button>
          </footer>
        </form>
      </div>
    </Modal>
  );
}

export default ExamFormModal;
