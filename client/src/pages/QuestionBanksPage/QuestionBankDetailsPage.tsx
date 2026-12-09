import PanelBack from '../../components/PanelBack/PanelBack';
import ListPagination from '../../components/ListPagination/ListPagination';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Plus, LibraryBig, Download } from 'lucide-react';

import AppLayout from '../../components/AppLayout/AppLayout';
import ExcelImportButton from '../../components/ExcelImportButton/ExcelImportButton';
import { getCurrentUser } from '../../api/authApi';

import useBankQuestions from '../../hooks/useBankQuestions';
import useImportBankQuestionsModal from '../../hooks/useImportBankQuestionsModal';
import ImportBankQuestionsModal from './components/ImportBankQuestionsModal';
import BankQuestionForm from './components/BankQuestionForm';
import Modal from '../../components/Modal/Modal';
import ConfirmDeleteModal from '../../components/Modal/ConfirmDeleteModal';
import BankQuestionList from './components/BankQuestionList';

import { getQuestionBankById, downloadBankQuestionsExport, type BankQuestion, type BankQuestionInput, type QuestionBank } from '../../api/questionBankApi';
import type { QuestionType } from '../../api/questionApi';
import { validateQuestionFields, type QuestionFieldErrors } from '../../utils/questionFieldValidation';

const EMPTY_OPTIONS = ['', ''];

const EMPTY_FORM: BankQuestionInput = {
  text: '',
  options: EMPTY_OPTIONS,
  correctOptionIndex: 0,
  correctOptionIndexes: [0],
  type: 'SINGLE',
  difficulty: 'Medium',
};

function QuestionBankDetailsPage() {
  const { bankId } = useParams();
  const navigate = useNavigate();
  const canManage = getCurrentUser()?.role !== 'SuperAdmin';

  const {
    questions,
    loading,
    error,
    reload,
    addQuestion,
    editQuestion,
    removeQuestion,
    page, pageSize, total, q, setPage, setSearch,
  } = useBankQuestions(bankId);

  const importModal = useImportBankQuestionsModal({
    bankId,
    onImported: reload,
  });

  const [form, setForm] = useState<BankQuestionInput>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<QuestionFieldErrors | null>(null);

  const [editing, setEditing] = useState<BankQuestion | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BankQuestion | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [saving, setSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [bank, setBank] = useState<QuestionBank | null>(null);
  const [bankError, setBankError] = useState('');
  useEffect(() => {
    if (!bankId) return;
    let active = true;
    getQuestionBankById(bankId).then(result => { if (active) { setBank(result); setBankError(''); } }).catch(() => { if (active) setBankError('دریافت مشخصات بانک ممکن نشد.'); });
    return () => { active = false; };
  }, [bankId]);

  function resetForm() {
    setFormOpen(false);
    setEditing(null);
    setFieldErrors(null);

    setForm({
      ...EMPTY_FORM,
      options: [...EMPTY_OPTIONS],
      correctOptionIndexes: [0],
    });
  }

  function startEdit(question: BankQuestion) {
    setFormOpen(true);
    setEditing(question);
    setFieldErrors(null);

    setForm({
      text: question.text,
      options: [...question.options],
      correctOptionIndex: question.correctOptionIndex,
      correctOptionIndexes: question.correctOptionIndexes?.length
        ? [...question.correctOptionIndexes]
        : [question.correctOptionIndex],
      type: question.type ?? 'SINGLE',
      difficulty: question.difficulty,
    });
  }

  function validateCurrent(nextText = form.text, nextOptions = form.options, nextType = form.type ?? 'SINGLE', nextIndexes = form.correctOptionIndexes ?? [form.correctOptionIndex]) {
    if (fieldErrors) setFieldErrors(validateQuestionFields(nextText, nextOptions, nextType, nextIndexes));
  }

  function updateText(value: string) {
    setForm((current) => ({ ...current, text: value }));
    validateCurrent(value);
  }

  function updateCorrectOptionIndexes(indexes: number[]) {
    const next = [...new Set(indexes)].sort((a, b) => a - b);
    setForm((current) => ({
      ...current,
      correctOptionIndex: next[0] ?? 0,
      correctOptionIndexes: next,
    }));
    validateCurrent(form.text, form.options, form.type ?? 'SINGLE', next);
  }

  function updateQuestionType(type: QuestionType) {
    let nextOptions = form.options;
    let nextIndexes = form.correctOptionIndexes ?? [form.correctOptionIndex];
    if (type === 'TRUE_FALSE') {
      nextOptions = ['درست', 'نادرست'];
      nextIndexes = [Math.min(nextIndexes[0] ?? form.correctOptionIndex, 1)];
    } else if (type === 'SINGLE') {
      nextIndexes = [nextIndexes[0] ?? form.correctOptionIndex];
    }
    setForm((current) => ({
      ...current,
      type,
      options: nextOptions,
      correctOptionIndex: nextIndexes[0] ?? 0,
      correctOptionIndexes: nextIndexes,
    }));
    validateCurrent(form.text, nextOptions, type, nextIndexes);
  }

  function updateOption(index: number, value: string) {
    const nextOptions = form.options.map((option, optionIndex) =>
      optionIndex === index ? value : option
    );
    setForm((current) => ({ ...current, options: nextOptions }));
    validateCurrent(form.text, nextOptions);
  }

  function addOption() {
    if (form.options.length >= 6 || form.type === 'TRUE_FALSE') return;
    const nextOptions = [...form.options, ''];
    setForm(current => ({ ...current, options: nextOptions }));
    validateCurrent(form.text, nextOptions);
  }

  function removeOption(index: number) {
    if (form.options.length <= 2 || form.type === 'TRUE_FALSE') return;
    const nextOptions = form.options.filter((_, i) => i !== index);
    const nextIndexes = (form.correctOptionIndexes ?? [form.correctOptionIndex])
      .filter((item) => item !== index)
      .map((item) => item > index ? item - 1 : item);
    setForm(current => ({
      ...current,
      options: nextOptions,
      correctOptionIndex: nextIndexes[0] ?? 0,
      correctOptionIndexes: nextIndexes,
    }));
    validateCurrent(form.text, nextOptions, form.type ?? 'SINGLE', nextIndexes);
  }

  async function handleExport() {
    if (!bankId || isExporting) return;
    setIsExporting(true);
    setExportError('');
    try {
      await downloadBankQuestionsExport(bankId);
    } catch {
      setExportError('خروجی گرفتن از سؤال‌های بانک ناموفق بود. دوباره تلاش کن.');
    } finally {
      setIsExporting(false);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();

    const correctIndexes = form.correctOptionIndexes ?? [form.correctOptionIndex];
    const questionType = form.type ?? 'SINGLE';
    const invalidFields = validateQuestionFields(form.text, form.options, questionType, correctIndexes);
    if (invalidFields) {
      setFieldErrors(invalidFields);
      return;
    }
    setFieldErrors(null);

    const input: BankQuestionInput = {
      text: form.text.trim(),
      options: form.options.map((option) => option.trim()),
      correctOptionIndex: correctIndexes[0] ?? form.correctOptionIndex,
      correctOptionIndexes: correctIndexes,
      type: questionType,
      difficulty: form.difficulty,
    };

    setSaving(true);

    try {
      const saved = editing
        ? await editQuestion(editing.id, input)
        : await addQuestion(input);

      if (saved) resetForm();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const removed = await removeQuestion(deleteTarget.id);
      if (removed) {
        if (editing?.id === deleteTarget.id) resetForm();
        setDeleteTarget(null);
      }
    } finally {
      setDeleting(false);
    }
  }

  return (
    <AppLayout title="مدیریت سؤال‌های بانک">
      <div className="mx-auto max-w-6xl" dir="rtl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <PanelBack onClick={() => navigate('/question-banks')} label="بازگشت به بانک‌ها" />

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              disabled={isExporting || total === 0}
              className="inline-flex items-center gap-2 rounded-xl border border-violet-200 px-3 py-2 text-sm font-medium text-violet-700 transition hover:bg-violet-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-violet-400/20 dark:text-violet-300 dark:hover:bg-violet-500/10"
            >
              <Download size={16} />
              {isExporting ? 'در حال آماده‌سازی...' : 'خروجی Excel'}
            </button>
            <ExcelImportButton onClick={importModal.open} />
          </div>
        )}
      </div>

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-violet-200/50 bg-gradient-to-bl from-violet-50 via-white to-white p-5 dark:border-violet-400/20 dark:from-violet-500/10 dark:via-slate-900 dark:to-slate-900">
        <div className="min-w-0"><p className="mb-2 inline-flex items-center gap-2 text-sm font-semibold text-brand-ink"><LibraryBig size={17}/> بانک سؤال</p><h1 className="break-words text-xl font-bold text-slate-800 dark:text-white">{bank?.name || "سؤال‌های بانک"}</h1><p className="mt-2 text-xs text-slate-500">{bank ? `دسته‌بندی: ${bank.category} • ${bank.questionCount.toLocaleString("fa-IR")} سؤال` : bankError || "سؤال‌ها را مدیریت کنید و پاسخ صحیح را مشخص کنید."}</p></div>
        {canManage && <button type="button" onClick={() => { resetForm(); setFormOpen(true); }} className="ui-primary-gradient inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"><Plus size={17}/> سؤال جدید</button>}
      </div>
      <section className="rounded-2xl border border-violet-100 bg-white p-4 dark:border-violet-400/15 dark:bg-slate-900 sm:p-5">
        <ListPagination {...{ page, pageSize, total, loading, q, setPage, setSearch }} />
        {error && <p role="alert" className="form-inline-error mb-3">{error}</p>}
        {exportError && <p role="alert" className="form-inline-error mb-3">{exportError}</p>}
        <BankQuestionList
          questions={questions}
          offset={(page - 1) * pageSize}
          loading={loading}
          onEdit={canManage ? startEdit : undefined}
          onDelete={canManage ? setDeleteTarget : undefined}
        />
      </section>
      </div>
      {canManage && <Modal isOpen={formOpen} onClose={() => { if (!saving) resetForm(); }} label={editing ? 'ویرایش سؤال بانک' : 'سؤال جدید بانک'} wide>
        <BankQuestionForm
          form={form}
          isEditing={editing !== null}
          saving={saving}
          error={error ?? ''}
          fieldErrors={fieldErrors}
          onTextChange={updateText}
          onOptionChange={updateOption}
          onAddOption={addOption}
          onRemoveOption={removeOption}
          onCorrectOptionChange={(index) => updateCorrectOptionIndexes([index])}
          onCorrectOptionIndexesChange={updateCorrectOptionIndexes}
          onQuestionTypeChange={updateQuestionType}
          onDifficultyChange={(difficulty) => setForm((current) => ({ ...current, difficulty }))}
          onSubmit={handleSubmit}
          onCancel={resetForm}
        />
      </Modal>}
      <ConfirmDeleteModal isOpen={!!deleteTarget} title="حذف سؤال بانک"
        description="آیا این سؤال از بانک حذف شود؟ این عملیات قابل بازگشت نیست."
        busy={deleting} error={error ?? undefined}
        onConfirm={handleDelete} onClose={() => { if (!deleting) setDeleteTarget(null); }}
      />
      {canManage && (
      <ImportBankQuestionsModal
        isOpen={importModal.isOpen}
        file={importModal.file}
        isImporting={importModal.isImporting}
        importError={importModal.importError}
        createdCount={importModal.createdCount}
        rowErrors={importModal.rowErrors}
        onFileSelected={importModal.handleFileSelected}
        onDownloadTemplate={importModal.downloadTemplate}
        onConfirm={importModal.confirmImport}
        onClose={importModal.close}
      />
      )}
    </AppLayout>
  );
}

export default QuestionBankDetailsPage;
