export type QuestionFieldErrors = {
  text?: string;
  options: Array<string | undefined>;
};

/** Returns per-textbox messages, or null when every required question field is valid. */
export function validateQuestionFields(
  text: string,
  options: string[],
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

  return errors.text || errors.options.some(Boolean) ? errors : null;
}
