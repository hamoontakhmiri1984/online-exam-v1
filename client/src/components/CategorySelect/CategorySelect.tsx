import { useState } from 'react';
import { X } from 'lucide-react';
import UiSelect from '../UiSelect';
import useCategories from '../../hooks/useCategories';

type CategorySelectProps = {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  invalid?: boolean;
  errorId?: string;
};

const inputClassName =
  'border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700 text-gray-800 dark:text-white rounded-xl px-4 py-2.5 text-sm outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-50 dark:focus:ring-brand-900 transition';

function CategorySelect({ value, onChange, label, invalid = false, errorId }: CategorySelectProps) {
  const { categories, loading, isProposing, addCategory, error, clearError } =
    useCategories();
  const [isAdding, setIsAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newNameError, setNewNameError] = useState('');

  // This control lives inside a form; do not introduce a nested form.
  async function handleAdd() {
    if (isProposing) return;
    if (!newName.trim()) {
      setNewNameError('نام دسته‌بندی را وارد کنید.');
      return;
    }
    setNewNameError('');
    const created = await addCategory(newName);
    if (created) {
      onChange(created.name);
      setNewName('');
      setNewNameError('');
      setIsAdding(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label className="text-sm text-gray-600 dark:text-gray-300">
          {label}
        </label>
      )}

      {error && (
        <p className="text-xs text-danger-600 flex items-center justify-between">
          {error}
          <button
            type="button"
            onClick={clearError}
            className="text-gray-400 hover:text-gray-600"
          >
            <X size={12} />
          </button>
        </p>
      )}

      {isAdding ? (
        <div className="flex gap-2">
          <div className="min-w-0 flex-1">
            <input
              autoFocus
              value={newName}
              aria-invalid={Boolean(newNameError)}
              aria-describedby={newNameError ? 'category-new-name-error' : undefined}
              onChange={(e) => {
                setNewName(e.target.value);
                if (newNameError && e.target.value.trim()) setNewNameError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleAdd();
                }
              }}
              placeholder="مثلاً: زبان آلمانی"
              className={inputClassName + ' w-full min-w-0' + (newNameError ? ' !border-danger-500 focus:!border-danger-500' : '')}
            />
            {newNameError && <p id="category-new-name-error" role="alert" className="mt-1 text-xs text-danger-600 dark:text-danger-400">{newNameError}</p>}
          </div>
          <button
            type="button"
            onClick={() => void handleAdd()}
            disabled={isProposing}
            className="shrink-0 whitespace-nowrap rounded-xl bg-brand-600 px-3 text-sm font-medium text-white hover:bg-brand-700 transition disabled:cursor-not-allowed disabled:opacity-50"
          >
            افزودن
          </button>
          <button
            type="button"
            onClick={() => {
              setIsAdding(false);
              setNewName('');
              setNewNameError('');
            }}
            className="shrink-0 whitespace-nowrap rounded-xl border border-gray-200 dark:border-gray-600 px-3 text-sm text-gray-500 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition"
          >
            انصراف
          </button>
        </div>
      ) : (
        <div className="relative w-full">
        <UiSelect
          value={value}
          onChange={(e) => {
            if (e.target.value === '__add__') {
              setIsAdding(true);
              return;
            }
            onChange(e.target.value);
          }}
          className="w-full"
          aria-invalid={invalid}
          aria-describedby={invalid ? errorId : undefined}
        >
          <option value="">
            {loading ? 'در حال بارگذاری...' : 'انتخاب کنید'}
          </option>
          {value && !categories.some((c) => c.name === value) && (
            <option value={value}>{value}</option>
          )}
          {categories.map((category) => (
            <option key={category.id} value={category.name}>
              {category.name}
            </option>
          ))}
          <option value="__add__">+ افزودنِ دسته‌بندیِ جدید</option>
        </UiSelect>
        </div>
      )}
    </div>
  );
}

export default CategorySelect;
