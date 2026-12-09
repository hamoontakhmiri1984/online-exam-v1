import { CheckCircle2, Plus, X } from 'lucide-react';
import UiSelect from './UiSelect';
import type { QuestionDifficulty } from '../api/questionBankApi';
import type { QuestionType } from '../api/questionApi';

type Props = {
  text: string;
  options: string[];
  correctOptionIndex: number;
  correctOptionIndexes?: number[];
  questionType?: QuestionType;
  onQuestionTypeChange?: (type: QuestionType) => void;
  onCorrectOptionIndexesChange?: (indexes: number[]) => void;
  onTextChange: (value: string) => void;
  onOptionChange: (index: number, value: string) => void;
  onCorrectOptionChange: (index: number) => void;
  onAddOption?: () => void;
  onRemoveOption?: (index: number) => void;
  difficulty?: QuestionDifficulty;
  onDifficultyChange?: (value: QuestionDifficulty) => void;
  disabled?: boolean;
  textError?: string;
  optionErrors?: Array<string | undefined>;
  answerError?: string;
};

/** Shared authoring controls for exam snapshots and reusable bank questions. */
export default function QuestionEditorFields({
  text,
  options,
  correctOptionIndex,
  correctOptionIndexes,
  questionType = 'SINGLE',
  onQuestionTypeChange,
  onCorrectOptionIndexesChange,
  onTextChange,
  onOptionChange,
  onCorrectOptionChange,
  onAddOption,
  onRemoveOption,
  difficulty,
  onDifficultyChange,
  disabled = false,
  textError,
  optionErrors = [],
  answerError,
}: Props) {
  const selectedIndexes = correctOptionIndexes ?? [correctOptionIndex];

  function selectCorrectOption(index: number) {
    if (questionType === 'MULTI') {
      const next = selectedIndexes.includes(index)
        ? selectedIndexes.filter((item) => item !== index)
        : [...selectedIndexes, index].sort((a, b) => a - b);
      if (onCorrectOptionIndexesChange) {
        onCorrectOptionIndexesChange(next);
      } else {
        onCorrectOptionChange(next[0] ?? 0);
      }
      return;
    }
    onCorrectOptionChange(index);
    onCorrectOptionIndexesChange?.([index]);
  }

  return (
    <fieldset disabled={disabled} className="space-y-5" dir="rtl">
      {onQuestionTypeChange && (
        <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">
          نوع سؤال
          <UiSelect
            className="mt-2 w-full"
            aria-label="نوع سؤال"
            value={questionType}
            disabled={disabled}
            onChange={(event) => onQuestionTypeChange(event.target.value as QuestionType)}
          >
            <option value="SINGLE">تک‌پاسخی</option>
            <option value="MULTI">چندپاسخی</option>
            <option value="TRUE_FALSE">درست / نادرست</option>
          </UiSelect>
          <span className="mt-1 block text-xs font-normal leading-5 text-slate-500 dark:text-slate-400">
            {questionType === 'MULTI'
              ? 'دانشجو می‌تواند چند گزینه انتخاب کند و همه گزینه‌های علامت‌خورده در کلید پاسخ ثبت می‌شوند.'
              : questionType === 'TRUE_FALSE'
                ? 'دو گزینه ثابت «درست» و «نادرست» دارد و فقط یکی از آن‌ها پاسخ صحیح است.'
                : 'دانشجو فقط یک گزینه را می‌تواند انتخاب کند.'}
          </span>
        </label>
      )}

      <div className="space-y-1">
        <label htmlFor="question-editor-text" className="block text-sm font-semibold text-slate-700 dark:text-slate-200">
          متن سؤال
        </label>
        <textarea
          value={text}
          onChange={(event) => onTextChange(event.target.value)}
          placeholder="صورت سؤال را اینجا بنویسید…"
          id="question-editor-text"
          aria-label="متن سوال"
          aria-invalid={Boolean(textError)}
          aria-describedby={textError ? 'question-editor-text-error' : undefined}
          required
          minLength={2}
          maxLength={5000}
          rows={3}
          className={'mt-2 w-full resize-y rounded-xl border bg-white p-3 text-sm leading-7 text-slate-800 outline-none transition-colors focus:ring-2 dark:bg-slate-800 dark:text-white ' + (textError
            ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-100 dark:border-rose-400 dark:focus:ring-rose-950'
            : 'border-violet-200 focus:border-violet-400 focus:ring-violet-400/15 dark:border-violet-400/25')}
        />
        {textError && (
          <p id="question-editor-text-error" role="alert" className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-300">
            {textError}
          </p>
        )}
      </div>

      <div>
        <p className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
          گزینه‌های پاسخ
          <span className="mr-2 text-xs font-normal text-slate-500">
            {questionType === 'MULTI' ? '(همه گزینه‌های صحیح را علامت بزنید)' : '(گزینه صحیح را انتخاب کنید)'}
          </span>
        </p>
        <div className="space-y-2.5">
          {options.map((option, index) => {
            const correct = selectedIndexes.includes(index);
            const isMulti = questionType === 'MULTI';
            const isTrueFalse = questionType === 'TRUE_FALSE';
            const selectedStyle = correct
              ? 'border-emerald-300 bg-emerald-50/70 dark:border-emerald-500/40 dark:bg-emerald-500/10'
              : 'border-slate-200 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-800/50';
            return (
              <div key={index} className={'flex min-w-0 items-center gap-2 rounded-xl border p-3 transition-colors sm:gap-3 ' + selectedStyle}>
                <input
                  type={isMulti ? 'checkbox' : 'radio'}
                  name={isMulti ? 'correct-options' : 'correct-option'}
                  aria-label={'گزینه ' + (index + 1) + (isMulti ? ' پاسخ صحیح است' : ' جواب درست است')}
                  checked={correct}
                  onChange={() => selectCorrectOption(index)}
                  className="h-4 w-4 shrink-0 accent-emerald-600"
                />
                <span className="w-10 shrink-0 text-xs text-slate-500">
                  گزینه {(index + 1).toLocaleString('fa-IR')}
                </span>
                <div className="min-w-0 flex-1">
                  <input
                    id={'question-editor-option-' + index}
                    value={option}
                    onChange={(event) => onOptionChange(index, event.target.value)}
                    placeholder={'متن گزینه ' + (index + 1)}
                    aria-label={'گزینه ' + (index + 1)}
                    aria-invalid={Boolean(optionErrors[index])}
                    aria-describedby={optionErrors[index] ? 'question-editor-option-error-' + index : undefined}
                    required
                    readOnly={isTrueFalse}
                    maxLength={1000}
                    className={'min-h-10 w-full min-w-0 rounded-lg border bg-white px-3 text-sm text-slate-800 outline-none focus:border-violet-400 dark:bg-slate-900 dark:text-white ' + (optionErrors[index]
                      ? 'border-rose-500 focus:border-rose-500 dark:border-rose-400'
                      : 'border-slate-200 dark:border-slate-600') + (isTrueFalse ? ' cursor-not-allowed bg-slate-100 dark:bg-slate-800' : '')}
                  />
                  {optionErrors[index] && (
                    <p id={'question-editor-option-error-' + index} role="alert" className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-300">
                      {optionErrors[index]}
                    </p>
                  )}
                </div>
                {correct && <CheckCircle2 aria-label="پاسخ صحیح" size={18} className="hidden shrink-0 text-emerald-600 sm:block" />}
                {!isTrueFalse && onRemoveOption && options.length > 2 && (
                  <button type="button" onClick={() => onRemoveOption(index)} aria-label={'حذف گزینه ' + (index + 1)} title="حذف گزینه" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10">
                    <X size={16} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {!onQuestionTypeChange || (questionType !== 'TRUE_FALSE' && onAddOption && options.length < 6) ? (
          onAddOption && options.length < 6 && (
            <button type="button" onClick={onAddOption} className="mt-3 inline-flex items-center gap-2 rounded-xl border border-dashed border-violet-200 px-4 py-2 text-sm font-semibold text-brand-ink hover:bg-violet-50 dark:border-violet-400/25">
              <Plus size={16} /> افزودن گزینه
            </button>
          )
        ) : null}
        {answerError && (
          <p role="alert" className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-300">
            {answerError}
          </p>
        )}
      </div>

      {onDifficultyChange && (
        <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">
          سطح سختی
          <UiSelect className="mt-2 w-full" aria-label="سطح سختی" value={difficulty ?? 'Medium'} onChange={(event) => onDifficultyChange(event.target.value as QuestionDifficulty)}>
            <option value="Easy">آسان</option>
            <option value="Medium">متوسط</option>
            <option value="Hard">سخت</option>
          </UiSelect>
        </label>
      )}
    </fieldset>
  );
}
