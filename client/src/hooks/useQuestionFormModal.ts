import { useRef, useState } from 'react';
import type { Question, QuestionType } from '../api/questionApi';
import { validateQuestionFields, type QuestionFieldErrors } from '../utils/questionFieldValidation';

export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 6;

type QuestionInput = Omit<Question, 'id' | 'examId'>;

type UseQuestionFormModalParams = {
  addItem: (input: QuestionInput) => Promise<unknown>;
  updateItem: (id: string, input: QuestionInput) => Promise<unknown>;
};

function useQuestionFormModal({
  addItem,
  updateItem,
}: UseQuestionFormModalParams) {
  const pending = useRef(false);
  const [isOpen, setIsOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [questionType, setQuestionTypeState] = useState<QuestionType>('SINGLE');
  const [correctOptionIndex, setCorrectOptionIndexState] = useState(0);
  const [correctOptionIndexes, setCorrectOptionIndexesState] = useState<number[]>([0]);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<QuestionFieldErrors | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function validateCurrent(nextText = text, nextOptions = options, nextType = questionType, nextIndexes = correctOptionIndexes) {
    if (fieldErrors) {
      setFieldErrors(validateQuestionFields(nextText, nextOptions, nextType, nextIndexes));
    }
  }

  function updateCorrectOptionIndexes(indexes: number[]) {
    const next = [...new Set(indexes)].sort((a, b) => a - b);
    setCorrectOptionIndexesState(next);
    setCorrectOptionIndexState(next[0] ?? 0);
    validateCurrent(text, options, questionType, next);
  }

  function updateCorrectOptionIndex(index: number) {
    setCorrectOptionIndexState(index);
    setCorrectOptionIndexesState([index]);
    validateCurrent(text, options, questionType, [index]);
  }

  function updateQuestionType(type: QuestionType) {
    let nextOptions = options;
    let nextIndexes = correctOptionIndexes;

    if (type === 'TRUE_FALSE') {
      nextOptions = ['درست', 'نادرست'];
      nextIndexes = [Math.min(correctOptionIndexes[0] ?? correctOptionIndex, 1)];
    } else if (questionType === 'TRUE_FALSE' && type === 'MULTI') {
      nextIndexes = [correctOptionIndexes[0] ?? 0];
    } else if (type === 'SINGLE') {
      nextIndexes = [correctOptionIndexes[0] ?? correctOptionIndex];
    }

    setQuestionTypeState(type);
    setOptions(nextOptions);
    setCorrectOptionIndexesState(nextIndexes);
    setCorrectOptionIndexState(nextIndexes[0] ?? 0);
    validateCurrent(text, nextOptions, type, nextIndexes);
  }

  function openAdd() {
    setValidationError(null);
    setFieldErrors(null);
    setEditingId(null);
    setText('');
    setOptions(['', '']);
    setQuestionTypeState('SINGLE');
    setCorrectOptionIndexState(0);
    setCorrectOptionIndexesState([0]);
    setIsOpen(true);
  }

  function openEdit(question: Question) {
    const type = question.type ?? 'SINGLE';
    const indexes = question.correctOptionIndexes?.length
      ? question.correctOptionIndexes
      : [question.correctOptionIndex];
    setValidationError(null);
    setFieldErrors(null);
    setEditingId(question.id);
    setText(question.text);
    setOptions([...question.options]);
    setQuestionTypeState(type);
    setCorrectOptionIndexesState(indexes);
    setCorrectOptionIndexState(indexes[0] ?? question.correctOptionIndex);
    setIsOpen(true);
  }

  function close() {
    setIsOpen(false);
    setValidationError(null);
    setFieldErrors(null);
  }

  function updateText(value: string) {
    setText(value);
    validateCurrent(value);
  }

  function updateOptionText(index: number, value: string) {
    const nextOptions = options.map((opt, i) => (i === index ? value : opt));
    setOptions(nextOptions);
    validateCurrent(text, nextOptions);
  }

  function addOption() {
    if (options.length >= MAX_OPTIONS || questionType === 'TRUE_FALSE') return;
    const nextOptions = [...options, ''];
    setOptions(nextOptions);
    validateCurrent(text, nextOptions);
  }

  function removeOption(index: number) {
    if (options.length <= MIN_OPTIONS || questionType === 'TRUE_FALSE') return;
    const nextOptions = options.filter((_, i) => i !== index);
    const nextIndexes = correctOptionIndexes
      .filter((item) => item !== index)
      .map((item) => (item > index ? item - 1 : item));
    setOptions(nextOptions);
    setCorrectOptionIndexesState(nextIndexes);
    setCorrectOptionIndexState(nextIndexes[0] ?? 0);
    validateCurrent(text, nextOptions, questionType, nextIndexes);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();

    // Block duplicate submissions until the pending request settles.
    if (pending.current) return;

    const trimmedOptions = options.map((opt) => opt.trim());
    const normalizedIndexes = [...new Set(correctOptionIndexes)].sort((a, b) => a - b);
    const invalidFields = validateQuestionFields(
      text,
      trimmedOptions,
      questionType,
      normalizedIndexes,
    );
    if (invalidFields) {
      setFieldErrors(invalidFields);
      setValidationError(null);
      return;
    }
    setFieldErrors(null);

    const questionData: QuestionInput = {
      text: text.trim(),
      options: trimmedOptions,
      correctOptionIndex: normalizedIndexes[0],
      correctOptionIndexes: normalizedIndexes,
      type: questionType,
    };

    pending.current = true;
    setValidationError(null);
    setIsSubmitting(true);

    let saved: unknown;

    try {
      saved = editingId
        ? await updateItem(editingId, questionData)
        : await addItem(questionData);
    } finally {
      pending.current = false;
      setIsSubmitting(false);
    }

    // Preserve the form contents after a failed save.
    if (saved) {
      setIsOpen(false);
    }
  }

  return {
    isOpen,
    editingId,
    text,
    setText: updateText,
    options,
    questionType,
    setQuestionType: updateQuestionType,
    correctOptionIndex,
    setCorrectOptionIndex: updateCorrectOptionIndex,
    correctOptionIndexes,
    setCorrectOptionIndexes: updateCorrectOptionIndexes,
    validationError,
    fieldErrors,
    isSubmitting,
    dismissValidationError: () => setValidationError(null),
    openAdd,
    openEdit,
    close,
    updateOptionText,
    addOption,
    removeOption,
    handleSubmit,
  };
}

export default useQuestionFormModal;
