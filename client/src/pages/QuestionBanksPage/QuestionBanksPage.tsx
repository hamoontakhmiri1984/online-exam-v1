import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, BookOpen, FolderPlus, Pencil, Plus, Trash2, XCircle, LibraryBig } from 'lucide-react';
import { getCurrentUser } from '../../api/authApi';
import AppLayout from '../../components/AppLayout/AppLayout';
import LearningPageLayout from '../../components/LearningPageLayout/LearningPageLayout';
import LearningContentCard from '../../components/LearningContentCard/LearningContentCard';
import EmptyState from '../../components/EmptyState/EmptyState';
import Spinner from '../../components/Spinner/Spinner';
import Toast from '../../components/Toast/Toast';
import CategorySelect from '../../components/CategorySelect/CategorySelect';
import ConfirmDeleteModal from '../../components/Modal/ConfirmDeleteModal';
import Modal from '../../components/Modal/Modal';
import ListPagination from '../../components/ListPagination/ListPagination';
import useQuestionBanks from '../../hooks/useQuestionBanks';
import type { QuestionBank, QuestionBankInput } from '../../api/questionBankApi';

const blank = (): QuestionBankInput => ({ name: '', category: '' });

export default function QuestionBanksPage() {
  const navigate = useNavigate();
  const canManage = getCurrentUser()?.role === 'Instructor';
  const { banks, loading, error, clearError, addBank, updateBank, deleteBank, page, pageSize, total, q, setPage, setSearch, reload } = useQuestionBanks();
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<QuestionBankInput>(blank);
  const [editing, setEditing] = useState<QuestionBank | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; category?: string }>({});
  const [deleteTarget, setDeleteTarget] = useState<QuestionBank | null>(null);
  const [deleting, setDeleting] = useState(false);

  function closeForm() {
    if (saving) return;
    setFormOpen(false);
    setEditing(null);
    setForm(blank());
    setFormError('');
    setFieldErrors({});
  }
  function create() {
    setEditing(null);
    setForm(blank());
    setFormError('');
    setFieldErrors({});
    clearError();
    setFormOpen(true);
  }
  function edit(bank: QuestionBank) {
    setEditing(bank);
    setForm({ name: bank.name, category: bank.category });
    setFormError('');
    setFieldErrors({});
    clearError();
    setFormOpen(true);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const input = { name: form.name.trim(), category: form.category.trim() };
    const errors: { name?: string; category?: string } = {};
    if (input.name.length < 2) errors.name = 'نام بانک باید حداقل دو حرف داشته باشد.';
    if (!input.category) errors.category = 'دسته‌بندی را انتخاب کنید.';
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setFormError('');
    setSaving(true);
    try {
      const saved = editing ? await updateBank(editing.id, input) : await addBank(input);
      if (saved) closeSavedForm();
      else setFormError('ذخیره انجام نشد؛ پیام خطای بالا را بررسی کنید.');
    } finally {
      setSaving(false);
    }
  }
  function closeSavedForm() {
    setFormOpen(false);
    setEditing(null);
    setForm(blank());
    setFormError('');
    setFieldErrors({});
  }
  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    clearError();
    try {
      if (await deleteBank(deleteTarget.id)) {
        setDeleteTarget(null);
      }
    } finally {
      setDeleting(false);
    }
  }

  return (
    <AppLayout title="بانک سؤال">
      {error && <Toast message={error} tone="danger" icon={XCircle} onDismiss={clearError}/>}
      <LearningPageLayout
        eyebrow="مدیریت محتوای آموزشی"
        title="بانک سؤال"
        description="سؤال‌ها را در بانک‌های موضوعی مرتب کنید؛ سپس برای آزمون و تمرین از آن‌ها استفاده کنید."
        icon={LibraryBig}
        actions={canManage ? (
          <>
            <Link
              to="/practice"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-violet-200 bg-white px-4 text-sm font-semibold text-brand-ink hover:bg-violet-50 dark:border-violet-400/25 dark:bg-slate-800"
            >
              مشاهده تمرین‌ها
              <ArrowLeft size={15} aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={create}
              className="ui-primary-gradient inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold"
            >
              <Plus size={18} aria-hidden="true" />
              بانک جدید
            </button>
          </>
        ) : undefined}
      >
          <ListPagination {...{ page, pageSize, total, loading, q, setPage, setSearch }} />
          {loading ? <Spinner label="در حال دریافت بانک‌های سؤال…" /> : error && !banks.length ? (
            <div className="py-8 text-center text-sm text-rose-600" role="alert"><p>{error}</p><button type="button" onClick={reload} className="mt-3 underline">تلاش مجدد</button></div>
          ) : !banks.length ? (
            <div className="py-12 text-center">
              <EmptyState icon={BookOpen} title={q ? 'بانک موردنظر پیدا نشد' : 'هنوز بانک سؤالی ندارید'} description={q ? 'عبارت جستجو را تغییر دهید.' : 'برای شروع، یک بانک بسازید و سؤال‌ها را به آن اضافه کنید.'}/>
              {canManage && !q && <button type="button" onClick={create} className="ui-primary-gradient mt-4 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold"><FolderPlus size={17}/> ساخت اولین بانک</button>}
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {banks.map(bank => (
                <LearningContentCard
                  key={bank.id}
                  kind="bank"
                  title={bank.name}
                  description={bank.category ? `دسته‌بندی: ${bank.category}` : 'بدون دسته‌بندی'}
                  questionCount={bank.questionCount}
                >
                  <button type="button" onClick={() => navigate(`/question-banks/${bank.id}`)} className="learning-content-card-primary">
                    مدیریت سؤال‌ها <ArrowLeft size={15} aria-hidden="true" />
                  </button>
                  {canManage && <>
                    <button type="button" onClick={() => edit(bank)} aria-label={`ویرایش ${bank.name}`} title="ویرایش" className="learning-content-card-action"><Pencil size={16} aria-hidden="true" /></button>
                    <button type="button" onClick={() => setDeleteTarget(bank)} aria-label={`حذف ${bank.name}`} title="حذف" className="learning-content-card-action learning-content-card-action--delete"><Trash2 size={16} aria-hidden="true" /></button>
                  </>}
                </LearningContentCard>
              ))}
            </div>
          )}
      </LearningPageLayout>
      <Modal isOpen={formOpen} onClose={closeForm} label={editing ? 'ویرایش بانک سؤال' : 'ایجاد بانک سؤال'}>
        <div dir="rtl">
          <div className="mb-5">
            <div className="mb-2 inline-flex items-center gap-2 text-brand-ink"><FolderPlus size={20}/><h2 className="text-lg font-bold text-slate-900 dark:text-white">{editing ? 'ویرایش بانک سؤال' : 'بانک سؤال جدید'}</h2></div>
            <p className="text-sm leading-6 text-slate-500 dark:text-slate-400">برای مرتب‌سازی سؤال‌ها، نام واضح و دسته‌بندی مشخص انتخاب کنید.</p>
          </div>
          <form onSubmit={submit} className="space-y-4">
            <label htmlFor="question-bank-name" className="block text-sm font-semibold text-slate-700 dark:text-slate-200">نام بانک
              <input
                id="question-bank-name"
                value={form.name}
                onChange={e => {
                  setForm(v => ({ ...v, name: e.target.value }));
                  if (fieldErrors.name) setFieldErrors(previous => ({ ...previous, name: undefined }));
                }}
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={fieldErrors.name ? 'question-bank-name-error' : undefined}
                required
                minLength={2}
                maxLength={160}
                placeholder="مثلاً ریاضی دهم ـ فصل اول"
                className={`mt-2 min-h-11 w-full rounded-xl border bg-white px-4 text-sm outline-none focus:border-violet-400 dark:bg-slate-800 dark:text-white ${fieldErrors.name ? 'border-rose-500 focus:ring-rose-100 dark:border-rose-400' : 'border-violet-200 dark:border-violet-400/25'}`}
              />
              {fieldErrors.name && <p id="question-bank-name-error" role="alert" className="mt-1 text-xs text-rose-600 dark:text-rose-300">{fieldErrors.name}</p>}
            </label>
            <div>
              <CategorySelect
                label="دسته‌بندی"
                value={form.category}
                invalid={Boolean(fieldErrors.category)}
                errorId="question-bank-category-error"
                onChange={category => {
                  setForm(v => ({ ...v, category }));
                  if (fieldErrors.category) setFieldErrors(previous => ({ ...previous, category: undefined }));
                }}
              />
              {fieldErrors.category && <p id="question-bank-category-error" role="alert" className="mt-1 text-xs text-rose-600 dark:text-rose-300">{fieldErrors.category}</p>}
            </div>
            {formError && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-200">{formError}</p>}
            <div className="ui-equal-actions pt-2">
              <button type="button" onClick={closeForm} disabled={saving} className="min-h-11 flex-1 rounded-xl border border-violet-200 px-4 text-sm font-semibold text-brand-ink dark:border-violet-400/25">انصراف</button>
              <button type="submit" disabled={saving} className="ui-primary-gradient min-h-11 flex-1 rounded-xl px-4 text-sm font-bold disabled:opacity-40">{saving ? 'در حال ثبت…' : editing ? 'ذخیره تغییرات' : 'ایجاد بانک'}</button>
            </div>
          </form>
        </div>
      </Modal>
      <ConfirmDeleteModal isOpen={!!deleteTarget} title="حذف بانک سؤال" description={`بانک «${deleteTarget?.name || ''}» به همراه سؤال‌های منبع حذف می‌شود. سؤال‌های کپی‌شده در تمرین‌های موجود مستقل هستند.`} busy={deleting} error={error ?? undefined} onConfirm={confirmDelete} onClose={() => { if (!deleting) setDeleteTarget(null); }}/>
    </AppLayout>
  );
}
