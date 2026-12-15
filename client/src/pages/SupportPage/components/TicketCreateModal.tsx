import type { FormEvent } from 'react';
import { CheckCircle2, ClipboardList, MessageSquareText, Send, Ticket } from 'lucide-react';
import Modal from '../../../components/Modal/Modal';
import Spinner from '../../../components/Spinner/Spinner';
import UiSelect from '../../../components/UiSelect';
import {
  ticketCategoryLabels,
  ticketPriorityLabels,
  type AvailableInstructor,
  type AvailableStudent,
  type TicketCategory,
  type TicketPriority,
} from '../../../api/supportTicketApi';

export type CreateTicketMode =
  | 'own-ticket'
  | 'student-message'
  | 'student-ticket';

type TicketCreateModalProps = {
  isOpen: boolean;
  saving: boolean;
  isTeacher: boolean;
  isStudent: boolean;
  mode: CreateTicketMode;
  teacherStudents: AvailableStudent[];
  teacherStudentsLoading: boolean;
  teacherStudentsError: string;
  targetStudentId: string;
  availableInstructors: AvailableInstructor[];
  assigneeId: string;
  subject: string;
  subjectError: string;
  category: TicketCategory;
  priority: TicketPriority;
  body: string;
  bodyError: string;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onTargetStudentChange: (value: string) => void;
  onAssigneeChange: (value: string) => void;
  onSubjectChange: (value: string) => void;
  onCategoryChange: (value: TicketCategory) => void;
  onPriorityChange: (value: TicketPriority) => void;
  onBodyChange: (value: string) => void;
};

export default function TicketCreateModal({
  isOpen,
  saving,
  isTeacher,
  isStudent,
  mode,
  teacherStudents,
  teacherStudentsLoading,
  teacherStudentsError,
  targetStudentId,
  availableInstructors,
  assigneeId,
  subject,
  subjectError,
  category,
  priority,
  body,
  bodyError,
  onClose,
  onSubmit,
  onTargetStudentChange,
  onAssigneeChange,
  onSubjectChange,
  onCategoryChange,
  onPriorityChange,
  onBodyChange,
}: TicketCreateModalProps) {
  const isDirectMessage = mode === 'student-message';
  const isTeacherToStudent = isTeacher && mode !== 'own-ticket';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      wide
      tall
      label={isDirectMessage ? 'ارسال پیام به دانشجو' : 'ثبت تیکت پشتیبانی'}
    >
      <div dir="rtl">
        <div className="mb-5 flex items-center gap-2 text-brand-ink">
          {isDirectMessage ? (
            <MessageSquareText size={20} aria-hidden="true" />
          ) : (
            <Ticket size={20} aria-hidden="true" />
          )}
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {isDirectMessage
              ? 'ارسال پیام به دانشجو'
              : mode === 'student-ticket'
                ? 'ثبت تیکت برای دانشجو'
                : 'ثبت تیکت جدید'}
          </h2>
        </div>

        <form noValidate onSubmit={onSubmit} className="space-y-4">
          {isTeacherToStudent && (
            <div>
              <label
                htmlFor="ticket-target-student"
                className="mb-1.5 block text-sm font-semibold dark:text-white"
              >
                دانشجو
              </label>
              {teacherStudentsLoading ? (
                <Spinner label="در حال دریافت فهرست دانشجویان…" compact />
              ) : teacherStudents.length ? (
                <UiSelect
                  id="ticket-target-student"
                  aria-label="دانشجوی موردنظر"
                  value={targetStudentId}
                  onChange={(event) => onTargetStudentChange(event.target.value)}
                >
                  <option value="">انتخاب دانشجو</option>
                  {teacherStudents.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.name || student.username || 'دانشجوی بدون نام'}
                    </option>
                  ))}
                </UiSelect>
              ) : (
                <p className="rounded-xl bg-amber-50 px-4 py-3 text-xs leading-6 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                  {teacherStudentsError ||
                    'در گروه‌های تأییدشدهٔ شما دانشجویی برای انتخاب وجود ندارد.'}
                </p>
              )}
            </div>
          )}

          {!isDirectMessage && (
            <div>
              <label
                htmlFor="ticket-subject"
                className="mb-1.5 block text-sm font-semibold dark:text-white"
              >
                موضوع
              </label>
              <input
                id="ticket-subject"
                required
                minLength={3}
                maxLength={160}
                value={subject}
                aria-invalid={Boolean(subjectError)}
                aria-describedby={
                  subjectError ? 'ticket-subject-error' : undefined
                }
                onChange={(event) => onSubjectChange(event.target.value)}
                placeholder="مثلاً پیگیری وضعیت آموزشی دانشجو"
                className={`min-h-11 w-full rounded-xl border bg-slate-50 px-4 text-sm outline-none focus:border-violet-400 dark:bg-slate-800 dark:text-white ${subjectError ? 'border-rose-500 dark:border-rose-400' : 'border-slate-200 dark:border-slate-700'}`}
              />
              {subjectError && (
                <p
                  id="ticket-subject-error"
                  role="alert"
                  className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-300"
                >
                  {subjectError}
                </p>
              )}
            </div>
          )}

          {isStudent && (
            <div>
              <label
                htmlFor="ticket-assignee"
                className="mb-1.5 block text-sm font-semibold dark:text-white"
              >
                مدرس مربوطه
              </label>
              {availableInstructors.length ? (
                <UiSelect
                  id="ticket-assignee"
                  aria-label="مدرس مربوطه"
                  value={assigneeId}
                  onChange={(event) => onAssigneeChange(event.target.value)}
                >
                  <option value="">انتخاب مدرس</option>
                  {availableInstructors.map((instructor) => (
                    <option key={instructor.id} value={instructor.id}>
                      {instructor.name || instructor.username || 'مدرس'}
                    </option>
                  ))}
                </UiSelect>
              ) : (
                <p className="rounded-xl bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                  برای ارسال تیکت به مدرس، ابتدا باید عضو یکی از گروه‌های آموزشی
                  باشید.
                </p>
              )}
            </div>
          )}

          {!isDirectMessage && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="ticket-category"
                  className="mb-1.5 block text-sm font-semibold dark:text-white"
                >
                  دسته‌بندی
                </label>
                <UiSelect
                  id="ticket-category"
                  value={category}
                  onChange={(event) =>
                    onCategoryChange(event.target.value as TicketCategory)
                  }
                  className="min-h-11 w-full rounded-xl border border-violet-200 bg-white px-3 text-sm dark:border-violet-400/25 dark:bg-slate-800 dark:text-white"
                >
                  {(Object.keys(ticketCategoryLabels) as TicketCategory[]).map(
                    (key) => (
                      <option key={key} value={key}>
                        {ticketCategoryLabels[key]}
                      </option>
                    ),
                  )}
                </UiSelect>
              </div>
              <div>
                <label
                  htmlFor="ticket-priority"
                  className="mb-1.5 block text-sm font-semibold dark:text-white"
                >
                  درجه اهمیت
                </label>
                <UiSelect
                  id="ticket-priority"
                  value={priority}
                  onChange={(event) =>
                    onPriorityChange(event.target.value as TicketPriority)
                  }
                  className="min-h-11 w-full rounded-xl border border-violet-200 bg-white px-3 text-sm dark:border-violet-400/25 dark:bg-slate-800 dark:text-white"
                >
                  {(Object.keys(ticketPriorityLabels) as TicketPriority[]).map(
                    (key) => (
                      <option key={key} value={key}>
                        {ticketPriorityLabels[key]}
                      </option>
                    ),
                  )}
                </UiSelect>
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="ticket-body"
              className="mb-1.5 block text-sm font-semibold dark:text-white"
            >
              {isDirectMessage ? 'متن پیام' : 'شرح درخواست'}
            </label>
            <textarea
              id="ticket-body"
              required
              minLength={5}
              maxLength={2000}
              rows={5}
              value={body}
              aria-invalid={Boolean(bodyError)}
              aria-describedby={bodyError ? 'ticket-body-error' : undefined}
              onChange={(event) => onBodyChange(event.target.value)}
              placeholder={
                isDirectMessage
                  ? 'پیام خود را برای دانشجو بنویسید…'
                  : 'درخواست را با جزئیات توضیح دهید…'
              }
              className={`w-full resize-none rounded-xl border bg-slate-50 p-4 text-sm leading-7 outline-none focus:border-violet-400 dark:bg-slate-800 dark:text-white ${bodyError ? 'border-rose-500 dark:border-rose-400' : 'border-slate-200 dark:border-slate-700'}`}
            />
            {bodyError && (
              <p
                id="ticket-body-error"
                role="alert"
                className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-300"
              >
                {bodyError}
              </p>
            )}
          </div>

          <p className="flex items-center gap-2 text-xs text-slate-500">
            <ClipboardList size={15} aria-hidden="true" />
            {isDirectMessage
              ? 'این پیام به‌صورت گفت‌وگوی جدید در مرکز پشتیبانی دانشجو ثبت می‌شود.'
              : 'پس از ثبت، کد رهگیری یکتا دریافت می‌کنید.'}
          </p>

          <button
            type="submit"
            disabled={
              saving ||
              (isStudent && !assigneeId) ||
              (isTeacherToStudent &&
                (!targetStudentId ||
                  teacherStudentsLoading ||
                  teacherStudents.length === 0))
            }
            className="ui-primary-gradient inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl font-bold disabled:opacity-40"
          >
            {isDirectMessage ? (
              <Send size={17} aria-hidden="true" />
            ) : (
              <CheckCircle2 size={17} aria-hidden="true" />
            )}
            {saving
              ? 'در حال ثبت…'
              : isDirectMessage
                ? 'ارسال پیام'
                : 'ثبت تیکت'}
          </button>
        </form>
      </div>
    </Modal>
  );
}
