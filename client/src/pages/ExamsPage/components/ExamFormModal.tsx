import { useEffect, useState } from 'react';
import { ClipboardCheck, Save, SquarePen, X } from 'lucide-react';
import Modal from '../../../components/Modal/Modal';
import { DURATION_PRESETS } from '../../../hooks/useExamFormModal';
import ExamFormCoreSection from './ExamFormCoreSection';
import ExamFormRulesSection from './ExamFormRulesSection';
import ExamFormGroupsSection from './ExamFormGroupsSection';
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
      <div dir="rtl" className="relative flex h-full min-h-0 flex-col pt-4 sm:pt-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 h-20 rounded-2xl bg-brand-50 opacity-70"
          style={{ width: '68%', clipPath: 'ellipse(78% 72% at 18% 0%)' }}
        />

        <div
          className="absolute top-3 z-10 rounded-full ui-primary-gradient px-7 py-2 text-sm font-bold text-white shadow-sm shadow-brand-600/20"
          style={{ left: '50%', transform: 'translateX(-50%)' }}
        >
          {heading}
        </div>

        <header className="relative mb-3 flex shrink-0 items-center justify-between gap-3 border-b border-brand-200 pb-3 pt-6 dark:border-slate-700">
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
              <ExamFormCoreSection
                title={title}
                onTitleChange={onTitleChange}
                category={category}
                onCategoryChange={onCategoryChange}
                scheduledDate={scheduledDate}
                onScheduledDateChange={onScheduledDateChange}
                scheduledTime={scheduledTime}
                onScheduledTimeChange={onScheduledTimeChange}
                durationMinutes={durationMinutes}
                onDurationChange={onDurationChange}
                titleError={titleError}
                categoryError={categoryError}
                dateError={dateError}
                timeError={timeError}
                durationError={durationError}
                showCustomDuration={showCustomDuration}
                setShowCustomDuration={setShowCustomDuration}
              />

              <ExamFormRulesSection
                allowReview={allowReview}
                onAllowReviewChange={onAllowReviewChange}
                multiAnswerScoring={multiAnswerScoring}
                onMultiAnswerScoringChange={onMultiAnswerScoringChange}
                negativeMarkingPenalty={negativeMarkingPenalty}
                onNegativeMarkingPenaltyChange={onNegativeMarkingPenaltyChange}
                maxAttempts={maxAttempts}
                onMaxAttemptsChange={onMaxAttemptsChange}
                attemptResultPolicy={attemptResultPolicy}
                onAttemptResultPolicyChange={onAttemptResultPolicyChange}
              />
            </div>

            <ExamFormGroupsSection
              availableGroups={availableGroups}
              groupIds={groupIds}
              groupsError={groupsError}
              onToggleGroup={onToggleGroup}
            />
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
