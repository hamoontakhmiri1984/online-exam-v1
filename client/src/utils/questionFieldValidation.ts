import type { QuestionType } from '../api/questionApi';

export type QuestionFieldErrors = {
  text?: string;
  options: Array<string | undefined>;
  answer?: string;
};

/** Returns per-field messages, or null when the question can be saved. */
export function validateQuestionFields(
  text: string,
  options: string[],
  type: QuestionType = 'SINGLE',
  correctOptionIndexes: number[] = [0],
): QuestionFieldErrors | null {
  const errors: QuestionFieldErrors = {
    options: options.map((option) =>
      option.trim() ? undefined : 'متن این گزینه را وارد کنید.',
    ),
  };

  if (!text.trim()) {
    errors.text = 'متن سؤال را وارد کنید.';
  } else if (text.trim().length < 2) {
    errors.text = 'متن سؤال باید حداقل دو حرف داشته باشد.';
  }

  const uniqueIndexes = new Set(correctOptionIndexes);
  const hasInvalidIndex = correctOptionIndexes.some(
    (index) => !Number.isInteger(index) || index < 0 || index >= options.length,
  );

  if (uniqueIndexes.size !== correctOptionIndexes.length || hasInvalidIndex) {
    errors.answer = 'پاسخ صحیح باید از بین گزینه‌های موجود انتخاب شود.';
  } else if (type === 'MULTI' && correctOptionIndexes.length < 2) {
    errors.answer = 'برای سؤال چندپاسخی دست‌کم دو گزینه صحیح انتخاب کنید.';
  } else if (type !== 'MULTI' && correctOptionIndexes.length !== 1) {
    errors.answer = 'برای این نوع سؤال دقیقاً یک گزینه صحیح انتخاب کنید.';
  } else if (type === 'TRUE_FALSE' && options.length !== 2) {
    errors.answer = 'سؤال درست/نادرست باید دقیقاً دو گزینه داشته باشد.';
  }

  return errors.text || errors.options.some(Boolean) || errors.answer
    ? errors
    : null;
}
