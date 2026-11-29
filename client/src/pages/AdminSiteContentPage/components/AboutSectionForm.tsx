import { useState } from 'react';
import { Plus, X, Save } from 'lucide-react';
import { ICON_NAMES, resolveIcon, DEFAULT_ICON_NAME } from '../../../constants/iconRegistry';

type Pillar = { icon: string; title: string; description: string };

type AboutSectionFormProps = {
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

function readPillars(data: Record<string, unknown>): Pillar[] {
  const value = data.pillars;
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is Record<string, unknown> => typeof v === 'object' && v !== null)
    .map((v) => ({
      icon: typeof v.icon === 'string' ? v.icon : DEFAULT_ICON_NAME,
      title: typeof v.title === 'string' ? v.title : '',
      description: typeof v.description === 'string' ? v.description : '',
    }));
}

function AboutSectionForm({ initialData, saving, onSave }: AboutSectionFormProps) {
  const [formError, setFormError] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [title, setTitle] = useState(() => readString(initialData, 'title'));
  const [description, setDescription] = useState(() =>
    readString(initialData, 'description')
  );
  const [pillars, setPillars] = useState<Pillar[]>(() => readPillars(initialData));
  const titleError = attempted && !title.trim();
  const descriptionError = attempted && !description.trim();

  function updatePillar(index: number, patch: Partial<Pillar>) {
    setPillars((prev) => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  }

  function removePillar(index: number) {
    setPillars((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setAttempted(true);
    if (!title.trim() || !description.trim() || pillars.some(p => !p.title.trim() || !p.description.trim())) return;
    setFormError('');
    const saved = await onSave({
      title: title.trim(),
      description: description.trim(),
      pillars: pillars.map((p) => ({
        icon: p.icon,
        title: p.title.trim(),
        description: p.description.trim(),
      })),
    });
    if (!saved) setFormError('ذخیره انجام نشد؛ لطفاً دوباره تلاش کنید.');
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
      {formError && <p role="alert" className="form-inline-error">{formError}</p>}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="about-title" className={labelClass}>عنوان</label>
        <input
          id="about-title"
          value={title}
          aria-invalid={Boolean(titleError)}
          aria-describedby={titleError ? 'about-title-error' : undefined}
          onChange={(e) => setTitle(e.target.value)}
          className={inputClass + (titleError ? ' !border-danger-500 focus:!border-danger-500 focus:!ring-danger-50' : '')}
        />
        {titleError && <p id="about-title-error" role="alert" className="text-xs text-danger-600 dark:text-danger-400">عنوان را وارد کنید.</p>}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="about-description" className={labelClass}>متن</label>
        <textarea
          id="about-description"
          value={description}
          aria-invalid={Boolean(descriptionError)}
          aria-describedby={descriptionError ? 'about-description-error' : undefined}
          onChange={(e) => setDescription(e.target.value)}
          rows={4}
          className={inputClass + ' resize-y' + (descriptionError ? ' !border-danger-500 focus:!border-danger-500 focus:!ring-danger-50' : '')}
        />
        {descriptionError && <p id="about-description-error" role="alert" className="text-xs text-danger-600 dark:text-danger-400">متن این بخش را وارد کنید.</p>}
      </div>

      <div className="flex flex-col gap-3">
        <label className={labelClass}>ستون‌ها</label>
        {pillars.map((pillar, index) => {
          const Icon = resolveIcon(pillar.icon);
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
                    value={pillar.icon}
                    onChange={(e) => updatePillar(index, { icon: e.target.value })}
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
                  onClick={() => removePillar(index)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 transition hover:bg-danger-50 hover:text-danger-600 dark:hover:bg-danger-950/40"
                >
                  <X size={14} />
                </button>
              </div>

              <input
                id={'about-pillar-title-' + index}
                value={pillar.title}
                aria-invalid={attempted && !pillar.title.trim()}
                aria-describedby={attempted && !pillar.title.trim() ? 'about-pillar-title-error-' + index : undefined}
                onChange={(e) => updatePillar(index, { title: e.target.value })}
                placeholder="عنوان"
                className={inputClass + (attempted && !pillar.title.trim() ? ' !border-danger-500 focus:!border-danger-500 focus:!ring-danger-50' : '')}
              />
              {attempted && !pillar.title.trim() && <p id={'about-pillar-title-error-' + index} role="alert" className="text-xs text-danger-600 dark:text-danger-400">عنوان ستون را وارد کنید.</p>}
              <textarea
                id={'about-pillar-description-' + index}
                value={pillar.description}
                aria-invalid={attempted && !pillar.description.trim()}
                aria-describedby={attempted && !pillar.description.trim() ? 'about-pillar-description-error-' + index : undefined}
                onChange={(e) => updatePillar(index, { description: e.target.value })}
                placeholder="توضیح"
                rows={2}
                className={inputClass + ' resize-y' + (attempted && !pillar.description.trim() ? ' !border-danger-500 focus:!border-danger-500 focus:!ring-danger-50' : '')}
              />
              {attempted && !pillar.description.trim() && <p id={'about-pillar-description-error-' + index} role="alert" className="text-xs text-danger-600 dark:text-danger-400">توضیح ستون را وارد کنید.</p>}
            </div>
          );
        })}

        <button
          type="button"
          onClick={() =>
            setPillars((prev) => [
              ...prev,
              { icon: DEFAULT_ICON_NAME, title: '', description: '' },
            ])
          }
          className="inline-flex w-fit items-center gap-1.5 rounded-xl border border-dashed border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-500 transition hover:border-brand-400 hover:text-brand-ink dark:border-gray-600 dark:text-gray-400"
        >
          <Plus size={13} />
          افزودنِ ستون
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

export default AboutSectionForm;
