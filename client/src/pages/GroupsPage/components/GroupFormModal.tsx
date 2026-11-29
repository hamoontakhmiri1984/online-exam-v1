import { Check, Save } from 'lucide-react';
import { userDisplayName } from '../../../lib/userDisplayName';
import Modal from '../../../components/Modal/Modal';
import UiSelect from '../../../components/UiSelect';
import type { Category } from '../../../constants/categories';
import type { Student } from '../../../api/studentApi';
import CategorySelect from '../../../components/CategorySelect/CategorySelect';
import {
  GROUP_CARD_COLOR_OPTIONS,
  GROUP_CARD_DEFAULT_COLOR,
  type GroupCardColor,
} from '../../../constants/groupCardColors';

type InstructorOption = {
  id: string;
  name: string | null;
  username: string | null;
};

type GroupFormModalProps = {
  isOpen: boolean;
  isEditing: boolean;
  isAdmin: boolean;
  name: string;
  onNameChange: (value: string) => void;
  category: Category | '';
  onCategoryChange: (value: Category) => void;
  cardColor: GroupCardColor;
  onCardColorChange: (value: GroupCardColor) => void;
  instructors: InstructorOption[];
  instructorsLoading: boolean;
  instructorId: string;
  onInstructorChange: (value: string) => void;
  students: Student[];
  studentIds: string[];
  onToggleStudent: (studentId: string) => void;
  onSubmit: (event: React.FormEvent) => void;
  validationError?: string | null;
  onClose: () => void;
};

const labelClassName =
  'mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300';

const fieldClassName =
  'min-h-10 w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 hover:border-violet-200 focus:border-violet-400 focus:ring-2 focus:ring-violet-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-violet-400 dark:focus:ring-violet-500/10';

function GroupFormModal({
  isOpen,
  isEditing,
  isAdmin,
  name,
  onNameChange,
  category,
  onCategoryChange,
  cardColor,
  onCardColorChange,
  instructors,
  instructorsLoading,
  instructorId,
  onInstructorChange,
  students,
  studentIds,
  onToggleStudent,
  onSubmit,
  validationError,
  onClose,
}: GroupFormModalProps) {
  const selectedInstructor = instructors.find(
    (item) => item.id === instructorId,
  );
  const nameError = Boolean(validationError && name.trim().length < 2);
  const categoryError = Boolean(validationError && !category);
  const instructorError = Boolean(validationError && isAdmin && !instructorId);
  const hasInlineValidationError = nameError || categoryError || instructorError;

  return (
    <Modal isOpen={isOpen} onClose={onClose} medium label="فرم گروه آموزشی">
      <div dir="rtl">
        <header className="mb-4 flex items-center justify-between gap-3 border-b border-violet-100 pb-3 dark:border-violet-400/15">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {isEditing ? 'ویرایش گروه' : 'گروه جدید'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              مشخصات گروه و رنگ کارت آن را تعیین کنید.
            </p>
          </div>
        </header>

        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
          {validationError && !hasInlineValidationError && (
            <p role="alert" className="form-inline-error">
              {validationError}
            </p>
          )}

          {isAdmin && (
            <div className="min-w-0">
              <label htmlFor="group-instructor" className={labelClassName}>
                مدرس مسئول گروه
              </label>
              <UiSelect
                id="group-instructor"
                aria-label="مدرس مسئول گروه"
                value={instructorId}
                onChange={(event) => onInstructorChange(event.target.value)}
                disabled={
                  isEditing ||
                  instructorsLoading ||
                  instructors.length === 0
                }
                className={instructorError ? 'w-full [&_.ui-select-trigger]:!border-rose-500' : 'w-full'}
                aria-invalid={instructorError}
                aria-describedby={instructorError ? 'group-instructor-error' : undefined}
              >
                <option value="">
                  {instructorsLoading
                    ? 'در حال دریافت فهرست مدرس‌ها…'
                    : 'مدرس را انتخاب کنید'}
                </option>
                {instructors.map((instructor) => (
                  <option key={instructor.id} value={instructor.id}>
                    {instructor.name || instructor.username || instructor.id}
                    {instructor.username ? ' · ' + instructor.username : ''}
                  </option>
                ))}
              </UiSelect>
              {isEditing ? (
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  مالک گروه ({selectedInstructor?.name ||
                    selectedInstructor?.username ||
                    instructorId}) در ویرایش تغییر نمی‌کند.
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  گروه به نام مدرس انتخاب‌شده ساخته می‌شود.
                </p>
              )}
              {instructorError && (
                <p id="group-instructor-error" role="alert" className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-300">
                  مدرس مسئول گروه را انتخاب کنید.
                </p>
              )}
              {!instructorsLoading && instructors.length === 0 && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-300">
                  مدرس تأییدشده‌ای برای انتخاب وجود ندارد.
                </p>
              )}
            </div>
          )}

          <section className="grid min-w-0 grid-cols-1 gap-3">
            <div className="min-w-0">
              <label htmlFor="group-name" className={labelClassName}>
                نام گروه
              </label>
              <input
                id="group-name"
                value={name}
                required
                minLength={2}
                aria-invalid={nameError}
                aria-describedby={nameError ? 'group-name-error' : undefined}
                onChange={(event) => onNameChange(event.target.value)}
                className={nameError ? fieldClassName + ' !border-rose-500 focus:!ring-rose-100' : fieldClassName}
                placeholder="مثلاً: ریاضی دهم - پاییز"
              />
              {nameError && (
                <p id="group-name-error" role="alert" className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-300">
                  نام گروه باید حداقل دو حرف داشته باشد.
                </p>
              )}
            </div>

            <div
              className={`min-w-0 [&>div>label]:!text-xs [&>div>label]:!font-semibold [&>div>label]:!text-slate-600 dark:[&>div>label]:!text-slate-300 ${categoryError ? '[&_.ui-select-trigger]:!border-rose-500' : ''}`}
            >
              <CategorySelect
                label="دسته‌بندی موضوعی"
                value={category}
                invalid={categoryError}
                errorId="group-category-error"
                onChange={(value) => onCategoryChange(value as Category)}
              />
              {categoryError && (
                <p id="group-category-error" role="alert" className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-300">
                  دسته‌بندی را انتخاب کنید.
                </p>
              )}
            </div>
          </section>

          <fieldset className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-700 dark:bg-slate-800/35">
            <legend className="px-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
              رنگ کارت
              <span className="mr-1 font-normal text-slate-400">
                (اختیاری)
              </span>
            </legend>
            <p className="mb-2 mt-1 text-[10px] text-slate-400">
              رنگ دلخواه را برای تشخیص سریع‌تر گروه انتخاب کنید.
            </p>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                aria-label="رنگ پیش‌فرض بنفش"
                aria-pressed={cardColor === GROUP_CARD_DEFAULT_COLOR}
                onClick={() =>
                  onCardColorChange(GROUP_CARD_DEFAULT_COLOR)
                }
                className={`flex min-h-9 min-w-0 items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500 ${cardColor === GROUP_CARD_DEFAULT_COLOR
                  ? 'border-violet-400 bg-violet-50 text-violet-800 dark:border-violet-300 dark:bg-violet-950/35 dark:text-violet-200'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-violet-200 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-300'
                }`}
              >
                <span className="grid size-5 shrink-0 place-items-center rounded-full border border-violet-300 bg-[linear-gradient(135deg,#d8c6fa,#f0e9ff)]">
                  {cardColor === GROUP_CARD_DEFAULT_COLOR && (
                    <Check size={12} className="text-violet-800" />
                  )}
                </span>
                <span className="min-w-0 truncate">بنفش فعلی</span>
              </button>

              {GROUP_CARD_COLOR_OPTIONS.map((option) => {
                const isSelected = cardColor === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-label={option.label}
                    aria-pressed={isSelected}
                    onClick={() => onCardColorChange(option.value)}
                    className={`flex min-h-9 min-w-0 items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500 ${isSelected
                      ? 'border-violet-400 bg-violet-50 text-violet-800 dark:border-violet-300 dark:bg-violet-950/35 dark:text-violet-200'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-violet-200 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-300'
                    }`}
                  >
                    <span
                      className="grid size-5 shrink-0 place-items-center rounded-full border border-black/10"
                      style={{ backgroundColor: option.swatch }}
                    >
                      {isSelected && (
                        <Check size={12} className="text-slate-700" />
                      )}
                    </span>
                    <span className="min-w-0 truncate">{option.label}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {!isAdmin ? (
            <section className="flex min-w-0 flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  اعضای گروه
                </label>
                <span className="text-[11px] text-slate-400">
                  {studentIds.length.toLocaleString('fa-IR')} نفر انتخاب‌شده
                </span>
              </div>
              <div className="max-h-[min(38dvh,20rem)] overflow-y-auto overscroll-contain rounded-xl border border-slate-200 dark:border-slate-700">
                {students.length === 0 ? (
                  <p className="p-4 text-center text-xs text-slate-400">
                    هنوز دانشجویی ثبت نشده
                  </p>
                ) : (
                  students.map((student) => (
                    <label
                      key={student.id}
                      className="flex cursor-pointer items-center gap-3 border-b border-slate-100 px-3.5 py-2 text-sm last:border-0 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
                    >
                      <input
                        type="checkbox"
                        checked={studentIds.includes(student.id)}
                        onChange={() => onToggleStudent(student.id)}
                        className="h-4 w-4 rounded accent-violet-600 focus-visible:outline-2 focus-visible:outline-violet-500"
                      />
                      <span className="min-w-0 truncate text-slate-700 dark:text-slate-200">
                        {userDisplayName(student)}
                      </span>
                      <span className="mr-auto shrink-0 text-xs text-slate-400">
                        {student.username}
                      </span>
                    </label>
                  ))
                )}
              </div>
            </section>
          ) : (
            <p className="rounded-xl border border-violet-100 bg-violet-50/60 px-3.5 py-2.5 text-xs leading-5 text-violet-900 dark:border-violet-400/15 dark:bg-violet-500/10 dark:text-violet-200">
              پس از ساخت گروه، مدرس مسئول می‌تواند دانشجویان را از پنل خودش به
              گروه اضافه کند.
            </p>
          )}

          <footer className="ui-equal-actions border-t border-slate-100 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="min-h-10 rounded-xl border border-slate-200 px-5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={
                isAdmin &&
                (!instructorId || instructorsLoading || instructors.length === 0)
              }
              className="ui-primary-gradient inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-6 text-sm font-bold text-white shadow-sm shadow-violet-600/15 transition hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save size={16} />
              {isEditing ? 'ذخیره تغییرات' : 'ساخت گروه'}
            </button>
          </footer>
        </form>
      </div>
    </Modal>
  );
}

export default GroupFormModal;
