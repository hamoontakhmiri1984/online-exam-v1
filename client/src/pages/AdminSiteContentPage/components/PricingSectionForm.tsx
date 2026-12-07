import { useState } from 'react';
import { Save } from 'lucide-react';

type PricingSectionFormProps = {
  initialData: Record<string, unknown>;
  saving: boolean;
  onSave: (data: Record<string, unknown>) => Promise<boolean>;
};

const inputClass =
  'w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 text-sm text-gray-800 outline-none transition focus:border-brand-400 focus:ring-4 focus:ring-brand-50 dark:border-gray-600 dark:bg-gray-700 dark:text-white dark:focus:ring-brand-900';
const labelClass = 'text-xs font-semibold text-gray-600 dark:text-gray-300';

function readString(data: Record<string, unknown>, key: string, fallback = ''): string {
  const value = data[key];
  return typeof value === 'string' ? value : fallback;
}

function PricingSectionForm({ initialData, saving, onSave }: PricingSectionFormProps) {
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ title?: string; subtitle?: string }>({});
  const [title, setTitle] = useState(() => readString(initialData, 'title'));
  const [subtitle, setSubtitle] = useState(() => readString(initialData, 'subtitle'));

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const errors: { title?: string; subtitle?: string } = {};
    if (!title.trim()) errors.title = 'عنوان را وارد کنید.';
    if (!subtitle.trim()) errors.subtitle = 'زیرعنوان را وارد کنید.';
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setFormError('');
    const saved = await onSave({ title: title.trim(), subtitle: subtitle.trim() });
    if (!saved) setFormError('ذخیره انجام نشد؛ دوباره تلاش کنید.');
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
      {formError && <p role="alert" className="form-inline-error">{formError}</p>}
      <p className="rounded-xl bg-gray-50 px-4 py-3 text-xs leading-6 text-gray-500 dark:bg-gray-800/60 dark:text-gray-400">
        کارت‌های پلن و قیمت‌ها از تنظیماتِ پلن‌ها میان، نه از این‌جا - این
        بخش فقط عنوان و زیرعنوانِ بالای جدولِ قیمت رو کنترل می‌کنه.
      </p>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="site-section-title" className={labelClass}>عنوان</label>
        <input
          id="site-section-title"
          value={title}
          aria-invalid={Boolean(fieldErrors.title)}
          aria-describedby={fieldErrors.title ? 'site-section-title-error' : undefined}
          onChange={(e) => {
            setTitle(e.target.value);
            if (fieldErrors.title && e.target.value.trim()) setFieldErrors(previous => ({ ...previous, title: undefined }));
          }}
          className={fieldErrors.title ? inputClass + ' !border-danger-500 focus:!border-danger-500 focus:!ring-danger-50' : inputClass}
        />
        {fieldErrors.title && <p id="site-section-title-error" role="alert" className="text-xs text-danger-600 dark:text-danger-400">{fieldErrors.title}</p>}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="site-section-subtitle" className={labelClass}>زیرعنوان</label>
        <input
          id="site-section-subtitle"
          value={subtitle}
          aria-invalid={Boolean(fieldErrors.subtitle)}
          aria-describedby={fieldErrors.subtitle ? 'site-section-subtitle-error' : undefined}
          onChange={(e) => {
            setSubtitle(e.target.value);
            if (fieldErrors.subtitle && e.target.value.trim()) setFieldErrors(previous => ({ ...previous, subtitle: undefined }));
          }}
          className={fieldErrors.subtitle ? inputClass + ' !border-danger-500 focus:!border-danger-500 focus:!ring-danger-50' : inputClass}
        />
        {fieldErrors.subtitle && <p id="site-section-subtitle-error" role="alert" className="text-xs text-danger-600 dark:text-danger-400">{fieldErrors.subtitle}</p>}
      </div>

      <button
        type="submit"
        disabled={saving}
        className="inline-flex w-fit items-center gap-1.5 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Save size={15} />
        {saving ? 'در حال ذخیره...' : 'ذخیره'}
      </button>
    </form>
  );
}

export default PricingSectionForm;
