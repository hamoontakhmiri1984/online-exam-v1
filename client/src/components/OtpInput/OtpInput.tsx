import { useRef } from 'react';
import { toLatinDigits } from '../../utils/identifier';
import FieldError from '../FieldError/FieldError';

type OtpInputProps = {
  length?: number;
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
  error?: boolean;
  errorMessage?: string;
  autoFocus?: boolean;
};

function digitsOnly(raw: string): string {
  return toLatinDigits(raw).replace(/\D/g, '');
}

function OtpInput({
  length = 6,
  value,
  onChange,
  disabled = false,
  error = false,
  errorMessage,
  autoFocus = true,
}: OtpInputProps) {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const errorId = 'verification-code-error';
  const hasError = error || Boolean(errorMessage);
  const digits = Array.from({ length }, (_, i) => value[i] ?? '');

  function setDigitAt(index: number, digit: string) {
    if (!digit) {
      onChange(value.slice(0, index));
      return;
    }
    const next = digits.slice();
    next[index] = digit;
    onChange(next.join('').slice(0, length));
  }

  function focusIndex(index: number) {
    inputsRef.current[index]?.focus();
    inputsRef.current[index]?.select();
  }

  function handleChange(index: number, raw: string) {
    if (disabled) return;
    const cleaned = digitsOnly(raw);
    if (cleaned.length >= length) {
      onChange(cleaned.slice(0, length));
      focusIndex(length - 1);
      return;
    }
    if (!cleaned) {
      setDigitAt(index, '');
      return;
    }
    if (cleaned.length > 1) {
      const next = digits.slice();
      let cursor = index;
      for (const digit of cleaned) {
        if (cursor >= length) break;
        next[cursor] = digit;
        cursor += 1;
      }
      onChange(next.join('').slice(0, length));
      focusIndex(Math.min(cursor, length - 1));
      return;
    }
    setDigitAt(index, cleaned);
    if (index < length - 1) focusIndex(index + 1);
  }

  function handleKeyDown(
    index: number,
    event: React.KeyboardEvent<HTMLInputElement>,
  ) {
    if (event.key === 'Backspace' && !digits[index] && index > 0) {
      focusIndex(index - 1);
    } else if (event.key === 'ArrowRight' && index < length - 1) {
      focusIndex(index + 1);
    } else if (event.key === 'ArrowLeft' && index > 0) {
      focusIndex(index - 1);
    }
  }

  function handlePaste(
    index: number,
    event: React.ClipboardEvent<HTMLInputElement>,
  ) {
    const pasted = digitsOnly(event.clipboardData.getData('text'));
    if (!pasted) return;
    event.preventDefault();
    handleChange(index, pasted);
  }

  return (
    <div className="flex flex-col gap-1">
      <div dir="ltr" className="flex justify-center gap-2">
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(element) => {
              inputsRef.current[index] = element;
            }}
            type="text"
            inputMode="numeric"
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            maxLength={length}
            aria-label={'رقم ' + (index + 1) + ' کد تأیید'}
            aria-invalid={hasError ? true : undefined}
            aria-describedby={errorMessage ? errorId : undefined}
            autoFocus={autoFocus && index === 0}
            disabled={disabled}
            value={digit}
            onChange={(event) => handleChange(index, event.target.value)}
            onKeyDown={(event) => handleKeyDown(index, event)}
            onPaste={(event) => handlePaste(index, event)}
            onFocus={(event) => event.target.select()}
            className={[
              'h-12 min-w-0 max-w-11 flex-1 rounded-xl border text-center text-lg font-semibold outline-none transition duration-300 bg-gray-50 dark:bg-gray-700 text-gray-800 dark:text-white',
              hasError
                ? 'border-danger-400 focus:border-danger-500 focus:ring-4 focus:ring-danger-50 dark:focus:ring-danger-950'
                : 'border-gray-200 dark:border-gray-600 focus:bg-white dark:focus:bg-gray-700 focus:border-brand-400 focus:ring-4 focus:ring-brand-50 dark:focus:ring-brand-900',
              'disabled:opacity-60',
            ].join(' ')}
          />
        ))}
      </div>
      <FieldError id={errorId} message={errorMessage} />
    </div>
  );
}

export default OtpInput;
