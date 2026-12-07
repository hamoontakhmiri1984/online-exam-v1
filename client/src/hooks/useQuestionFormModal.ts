import { useRef, useState } from 'react';
import type { Question } from '../api/questionApi';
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
  const [correctOptionIndex, setCorrectOptionIndex] = useState(0);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<QuestionFieldErrors | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function openAdd() {
    setValidationError(null);
    setFieldErrors(null);
    setEditingId(null);
    setText('');
    setOptions(['', '']);
    setCorrectOptionIndex(0);
    setIsOpen(true);
  }

  function openEdit(question: Question) {
    setValidationError(null);
    setFieldErrors(null);
    setEditingId(question.id);
    setText(question.text);
    setOptions(question.options);
    setCorrectOptionIndex(question.correctOptionIndex);
    setIsOpen(true);
  }

  function close() {
    setIsOpen(false);
    setValidationError(null);
    setFieldErrors(null);
  }

  function updateText(value: string) {
    setText(value);
    if (fieldErrors) setFieldErrors(validateQuestionFields(value, options));
  }

  function updateOptionText(index: number, value: string) {
    const nextOptions = options.map((opt, i) => (i === index ? value : opt));
    setOptions(nextOptions);
    if (fieldErrors) setFieldErrors(validateQuestionFields(text, nextOptions));
  }

  function addOption() {
    if (options.length >= MAX_OPTIONS) return;
    const nextOptions = [...options, ''];
    setOptions(nextOptions);
    if (fieldErrors) setFieldErrors(validateQuestionFields(text, nextOptions));
  }

  function removeOption(index: number) {
    if (options.length <= MIN_OPTIONS) return;
    const nextOptions = options.filter((_, i) => i !== index);
    setOptions(nextOptions);
    if (fieldErrors) setFieldErrors(validateQuestionFields(text, nextOptions));
    if (correctOptionIndex === index) {
      setCorrectOptionIndex(0);
    } else if (correctOptionIndex > index) {
      setCorrectOptionIndex((prev) => prev - 1);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();

    // Block duplicate submissions until the pending request settles.
    if (pending.current) return;

    const trimmedOptions = options.map((opt) => opt.trim());

    const invalidFields = validateQuestionFields(text, trimmedOptions);
    if (invalidFields) {
      setFieldErrors(invalidFields);
      setValidationError(null);
      return;
    }
    setFieldErrors(null);

    const questionData: QuestionInput = {
      text: text.trim(),
      options: trimmedOptions,
      correctOptionIndex,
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
    correctOptionIndex,
    setCorrectOptionIndex,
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
