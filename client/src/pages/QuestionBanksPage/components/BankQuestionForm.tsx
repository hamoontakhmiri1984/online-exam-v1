import { Save, X } from 'lucide-react';
import QuestionEditorFields from '../../../components/QuestionEditorFields';
import type { BankQuestionInput, QuestionDifficulty } from '../../../api/questionBankApi';
import type { QuestionType } from '../../../api/questionApi';
import type { QuestionFieldErrors } from '../../../utils/questionFieldValidation';

type BankQuestionFormProps = {
  form: BankQuestionInput;
  isEditing: boolean;
  saving: boolean;
  error: string;
  fieldErrors: QuestionFieldErrors | null;
  onTextChange: (value: string) => void;
  onOptionChange: (index: number, value: string) => void;
  onAddOption: () => void;
  onRemoveOption: (index: number) => void;
  onCorrectOptionChange: (index: number) => void;
  onCorrectOptionIndexesChange?: (indexes: number[]) => void;
  onQuestionTypeChange?: (type: QuestionType) => void;
  onDifficultyChange: (value: QuestionDifficulty) => void;
  onSubmit: (event: React.FormEvent) => void;
  onCancel: () => void;
};

export default function BankQuestionForm({
  form, isEditing, saving, error, fieldErrors,
  onTextChange, onOptionChange, onAddOption, onRemoveOption,
  onCorrectOptionChange, onCorrectOptionIndexesChange, onQuestionTypeChange,
  onDifficultyChange, onSubmit, onCancel,
}: BankQuestionFormProps) {
  return (
    <form onSubmit={onSubmit} dir="rtl" className="space-y-5">
      <header>
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">{isEditing ? 'ویرایش سؤال' : 'سؤال جدید'}</h2>
        <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">صورت سؤال را بنویسید، نوع سؤال را انتخاب کنید و پاسخ صحیح را علامت بزنید.</p>
      </header>
      <QuestionEditorFields
        text={form.text}
        options={form.options}
        textError={fieldErrors?.text}
        optionErrors={fieldErrors?.options}
        answerError={fieldErrors?.answer}
        questionType={form.type}
        onQuestionTypeChange={onQuestionTypeChange}
        correctOptionIndex={form.correctOptionIndex}
        correctOptionIndexes={form.correctOptionIndexes}
        onCorrectOptionIndexesChange={onCorrectOptionIndexesChange}
        difficulty={form.difficulty}
        onTextChange={onTextChange}
        onOptionChange={onOptionChange}
        onAddOption={onAddOption}
        onRemoveOption={onRemoveOption}
        onCorrectOptionChange={onCorrectOptionChange}
        onDifficultyChange={onDifficultyChange}
        disabled={saving}
      />
      {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-200">{error}</p>}
      <footer className="ui-equal-actions border-t border-slate-100 pt-4 dark:border-white/10">
        <button type="button" onClick={onCancel} disabled={saving} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-violet-200 px-4 text-sm font-semibold text-brand-ink disabled:opacity-50 dark:border-violet-400/25"><X size={16} /> انصراف</button>
        <button type="submit" disabled={saving} className="ui-primary-gradient inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold disabled:opacity-40"><Save size={16} />{saving ? 'در حال ذخیره…' : isEditing ? 'ذخیره تغییرات' : 'افزودن سؤال'}</button>
      </footer>
    </form>
  );
}
