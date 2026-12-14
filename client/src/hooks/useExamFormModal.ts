import { useState } from 'react';
import type { AttemptResultPolicy, Exam, MultiAnswerScoring } from '../api/examApi';

export const DURATION_PRESETS = [10, 15, 30, 60];

const MIN_TITLE_LENGTH = 2;

type ExamInput = Omit<Exam, 'id'>;

type UseExamFormModalParams = {
  exams: Exam[];
  addItem: (input: ExamInput) => Promise<unknown>;
  updateItem: (id: string, input: ExamInput) => Promise<unknown>;
};

function isoToLocalDateAndTime(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

function localDateAndTimeToIso(date: string, time: string): string {
  const parsed = new Date(`${date}T${time}`);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
}

function useExamFormModal({
  exams,
  addItem,
  updateItem,
}: UseExamFormModalParams) {
  const [isOpen, setIsOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [scheduledDate, setScheduledDate] = useState(''); // 'YYYY-MM-DD'
  const [scheduledTime, setScheduledTime] = useState(''); // 'HH:mm'
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [allowReview, setAllowReview] = useState(true);
  const [multiAnswerScoring, setMultiAnswerScoring] = useState<MultiAnswerScoring>('ALL_OR_NOTHING');
  const [negativeMarkingPenalty, setNegativeMarkingPenalty] = useState(0);
  const [maxAttempts, setMaxAttempts] = useState(1);
  const [attemptResultPolicy, setAttemptResultPolicy] = useState<AttemptResultPolicy>('HIGHEST');
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function openAdd() {
    setEditingId(null);
    setTitle('');
    setCategory('');
    setScheduledDate('');
    setScheduledTime('');
    setDurationMinutes(30);
    setAllowReview(true);
    setMultiAnswerScoring('ALL_OR_NOTHING');
    setNegativeMarkingPenalty(0);
    setMaxAttempts(1);
    setAttemptResultPolicy('HIGHEST');
    setGroupIds([]);
    setValidationError(null);
    setIsOpen(true);
  }

  function openEdit(exam: Exam) {
    setEditingId(exam.id);
    setTitle(exam.title);
    setCategory(exam.category);
    const { date, time } = isoToLocalDateAndTime(exam.date);
    setScheduledDate(date);
    setScheduledTime(time);
    setDurationMinutes(exam.durationMinutes);
    setAllowReview(exam.allowReview);
    setMultiAnswerScoring(exam.multiAnswerScoring ?? 'ALL_OR_NOTHING');
    setNegativeMarkingPenalty(exam.negativeMarkingPenalty ?? 0);
    setMaxAttempts(exam.maxAttempts ?? 1);
    setAttemptResultPolicy(exam.attemptResultPolicy ?? 'HIGHEST');
    setGroupIds(exam.groupIds);
    setValidationError(null);
    setIsOpen(true);
  }

  function close() {
    setIsOpen(false);
  }

  function toggleGroup(id: string) {
    setGroupIds((prev) =>
      prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id]
    );
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (isSubmitting) return;

    if (
      !title.trim() ||
      !category.trim() ||
      !Number.isFinite(durationMinutes) ||
      durationMinutes <= 0
    ) {
      setValidationError(
        'لطفاً عنوان، دسته‌بندی و مدت زمان معتبر آزمون را پر کنید'
      );
      return;
    }

    if (title.trim().length < MIN_TITLE_LENGTH) {
      setValidationError(
        `عنوان آزمون باید حداقل ${MIN_TITLE_LENGTH} کاراکتر باشه`
      );
      return;
    }

    if (!scheduledDate || !scheduledTime) {
      setValidationError('لطفاً تاریخ و ساعت برگزاری آزمون را انتخاب کنید');
      return;
    }

    if (groupIds.length === 0) {
      setValidationError(
        'حداقل یک گروه رو انتخاب کن، وگرنه این آزمون برای هیچ‌کس قابل دیدن نیست'
      );
      return;
    }

    if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(scheduledTime)) {
      setValidationError('ساعت برگزاری باید به صورت ۲۴ ساعته باشد؛ مانند ۱۴:۳۰');
      return;
    }

    const existingExam = editingId
      ? exams.find((exam) => exam.id === editingId)
      : undefined;

    const scheduledIso = localDateAndTimeToIso(scheduledDate, scheduledTime);
    if (!scheduledIso || !Number.isFinite(Date.parse(scheduledIso))) {
      setValidationError('تاریخ و ساعت برگزاری معتبر نیست.');
      return;
    }

    // Validate past schedules only on creation or schedule changes, at minute precision.
    const currentMinute = Math.floor(Date.now() / 60_000);
    const isScheduledInPast =
      Math.floor(Date.parse(scheduledIso) / 60_000) < currentMinute;
    const isScheduleChanged =
      !existingExam ||
      Math.floor(Date.parse(existingExam.date) / 60_000) !==
        Math.floor(Date.parse(scheduledIso) / 60_000);

    if (isScheduledInPast && isScheduleChanged) {
      setValidationError('زمان برگزاری آزمون نمی‌تونه گذشته باشه');
      return;
    }

    const examData: ExamInput = {
      title: title.trim(),
      category: category.trim() as Exam['category'],
      date: scheduledIso,
      participants: existingExam?.participants ?? 0,
      status: existingExam?.status ?? ('upcoming' as const),
      durationMinutes,
      allowReview,
      multiAnswerScoring,
      negativeMarkingPenalty,
      maxAttempts,
      attemptResultPolicy,
      groupIds,
    };

    setValidationError(null);
    setIsSubmitting(true);
    try {
      const saved = editingId
        ? await updateItem(editingId, examData)
        : await addItem(examData);
      // The CRUD handler shows precise backend errors inside the dialog.
      if (saved) setIsOpen(false);
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'ذخیره آزمون انجام نشد.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return {
    isOpen,
    editingId,
    title,
    setTitle: (value: string) => {
      setTitle(value);
      setValidationError(null);
    },
    category,
    setCategory: (value: string) => {
      setCategory(value);
      setValidationError(null);
    },
    scheduledDate,
    setScheduledDate: (value: string) => {
      setScheduledDate(value);
      setValidationError(null);
    },
    scheduledTime,
    setScheduledTime: (value: string) => {
      setScheduledTime(value);
      setValidationError(null);
    },
    durationMinutes,
    setDurationMinutes: (value: number) => {
      setDurationMinutes(value);
      setValidationError(null);
    },
    allowReview,
    setAllowReview,
    multiAnswerScoring,
    setMultiAnswerScoring,
    negativeMarkingPenalty,
    setNegativeMarkingPenalty,
    maxAttempts,
    setMaxAttempts,
    attemptResultPolicy,
    setAttemptResultPolicy,
    groupIds,
    toggleGroup: (id: string) => {
      toggleGroup(id);
      setValidationError(null);
    },
    validationError,
    isSubmitting,
    dismissValidationError: () => setValidationError(null),
    openAdd,
    openEdit,
    close,
    handleSubmit,
  };
}

export default useExamFormModal;
