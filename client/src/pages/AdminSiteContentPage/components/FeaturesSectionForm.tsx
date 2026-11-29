import { useState } from 'react';
import { Plus, X, Save } from 'lucide-react';
import { ICON_NAMES, resolveIcon, DEFAULT_ICON_NAME } from '../../../constants/iconRegistry';

type FeatureItem = { icon: string; title: string; description: string };

type FeaturesSectionFormProps = {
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

function readItems(data: Record<string, unknown>): FeatureItem[] {
  const value = data.items;
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is Record<string, unknown> => typeof v === 'object' && v !== null)
    .map((v) => ({
      icon: typeof v.icon === 'string' ? v.icon : DEFAULT_ICON_NAME,
      title: typeof v.title === 'string' ? v.title : '',
      description: typeof v.description === 'string' ? v.description : '',
    }));
}

function FeaturesSectionForm({ initialData, saving, onSave }: FeaturesSectionFormProps) {
  const [formError, setFormError] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [title, setTitle] = useState(() => readString(initialData, 'title'));
  const [subtitle, setSubtitle] = useState(() => readString(initialData, 'subtitle'));
  const [items, setItems] = useState<FeatureItem[]>(() => readItems(initialData));
  const titleError = attempted && !title.trim();
  const subtitleError = attempted && !subtitle.trim();

  function updateItem(index: number, patch: Partial<FeatureItem>) {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  }

  function removeItem(index: number) {
    setItems((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setAttempted(true);
    if (!title.trim() || !subtitle.trim() || items.some(p => !p.title.trim() || !p.description.trim())) return;
    setFormError('');
    const saved = await onSave({
      title: title.trim(),
      subtitle: subtitle.trim(),
      items: items.map((it) => ({
        icon: it.icon,
        title: it.title.trim(),
        description: it.description.trim(),
      })),
    });
    if (!saved) setFormError('ذخیره انجام نشد؛ لطفاً دوباره تلاش کنید.');
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
      {formError && <p role="alert" className="form-inline-error">{formError}</p>}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="features-title" className={labelClass}>عنوان</label>
        <input
          id="features-title"
          value={title}
          aria-invalid={Boolean(titleError)}
          aria-describedby={titleError ? 'features-title-error' : undefined}
          onChange={(e) => setTitle(e.target.value)}
          className={inputClass + (titleError ? ' !border-danger-500 focus:!border-danger-500 focus:!ring-danger-50' : '')}
        />
        {titleError && <p id="features-title-error" role="alert" className="text-xs text-danger-600 dark:text-danger-400">عنوان را وارد کنید.</p>}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="features-subtitle" className={labelClass}>زیرعنوان</label>
        <input
          id="features-subtitle"
          value={subtitle}
          aria-invalid={Boolean(subtitleError)}
          aria-describedby={subtitleError ? 'features-subtitle-error' : undefined}
          onChange={(e) => setSubtitle(e.target.value)}
          className={inputClass + (subtitleError ? ' !border-danger-500 focus:!border-danger-500 focus:!ring-danger-50' : '')}
        />
        {subtitleError && <p id="features-subtitle-error" role="alert" className="text-xs text-danger-600 dark:text-danger-400">زیرعنوان را وارد کنید.</p>}
      </div>

      <div className="flex flex-col gap-3">
        <label className={labelClass}>امکانات</label>
        {items.map((item, index) => {
          const Icon = resolveIcon(item.icon);
          return (
            <div
              key={index}
              className="flex flex-col gap-3 rounded-xl border border-gray-100 p-4 dark:border-gray-800"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-ink dark:bg-brand-500/15">
                    <Icon size={16} />
                  </div>
                  <select
                    value={item.icon}
                    onChange={(e) => updateItem(index, { icon: e.target.value })}
                    className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs text-gray-600 outline-none dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200"
                  >
                    {ICON_NAMES.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => removeItem(index)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 transition hover:bg-danger-50 hover:text-danger-600 dark:hover:bg-danger-950/40"
                >
                  <X size={14} />
                </button>
              </div>

              <input
                id={'feature-title-' + index}
                value={item.title}
                aria-invalid={attempted && !item.title.trim()}
                aria-describedby={attempted && !item.title.trim() ? 'feature-title-error-' + index : undefined}
                onChange={(e) => updateItem(index, { title: e.target.value })}
                placeholder="عنوان"
                className={inputClass + (attempted && !item.title.trim() ? ' !border-danger-500 focus:!border-danger-500 focus:!ring-danger-50' : '')}
              />
              {attempted && !item.title.trim() && <p id={'feature-title-error-' + index} role="alert" className="text-xs text-danger-600 dark:text-danger-400">عنوان این امکان را وارد کنید.</p>}
              <textarea
                id={'feature-description-' + index}
                value={item.description}
                aria-invalid={attempted && !item.description.trim()}
                aria-describedby={attempted && !item.description.trim() ? 'feature-description-error-' + index : undefined}
                onChange={(e) => updateItem(index, { description: e.target.value })}
                placeholder="توضیح"
                rows={2}
                className={inputClass + ' resize-y' + (attempted && !item.description.trim() ? ' !border-danger-500 focus:!border-danger-500 focus:!ring-danger-50' : '')}
              />
              {attempted && !item.description.trim() && <p id={'feature-description-error-' + index} role="alert" className="text-xs text-danger-600 dark:text-danger-400">توضیح این امکان را وارد کنید.</p>}
            </div>
          );
        })}

        <button
          type="button"
          onClick={() =>
            setItems((prev) => [
              ...prev,
              { icon: DEFAULT_ICON_NAME, title: '', description: '' },
            ])
          }
          className="inline-flex w-fit items-center gap-1.5 rounded-xl border border-dashed border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-500 transition hover:border-brand-400 hover:text-brand-ink dark:border-gray-600 dark:text-gray-400"
        >
          <Plus size={13} />
          افزودنِ امکان
        </button>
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

export default FeaturesSectionForm;
