import type { Dispatch, SetStateAction } from 'react';
import { CalendarDays } from 'lucide-react';
import CategorySelect from '../../../components/CategorySelect/CategorySelect';
import PersianDatePicker from '../../../components/PersianDatePicker/PersianDatePicker';
import TimePicker from '../../../components/TimePicker/TimePicker';
import { DURATION_PRESETS } from '../../../hooks/useExamFormModal';
import { fieldClassName, labelClassName, panelClassName } from './examFormModal.styles';

type ExamFormCoreSectionProps = {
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
  titleError: boolean;
  categoryError: boolean;
  dateError: boolean;
  timeError: boolean;
  durationError: boolean;
  showCustomDuration: boolean;
  setShowCustomDuration: Dispatch<SetStateAction<boolean>>;
};

export default function ExamFormCoreSection({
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
  titleError,
  categoryError,
  dateError,
  timeError,
  durationError,
  showCustomDuration,
  setShowCustomDuration,
}: ExamFormCoreSectionProps) {
  return (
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
  );
}
