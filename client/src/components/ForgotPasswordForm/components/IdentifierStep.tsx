import Button from '../../Button/Button';
import TextBox from '../../TextBox/TextBox';
import Captcha from '../../Captcha/Captcha';
import FieldError from '../../FieldError/FieldError';
import type { CaptchaAnswer } from '../../../api/authApi';

type Props = {
  identifier: string;
  onIdentifierChange: (value: string) => void;
  identifierError?: string;
  onIdentifierBlur?: (value: string) => void;
  captcha: CaptchaAnswer | null;
  captchaRequired: boolean;
  captchaError?: string;
  onCaptchaChange: (value: CaptchaAnswer | null) => void;
  captchaResetSignal: number;
  loading: boolean;
  onSubmit: (event: React.FormEvent) => void;
};

function IdentifierStep({
  identifier,
  onIdentifierChange,
  identifierError,
  onIdentifierBlur,
  captcha,
  captchaRequired,
  captchaError,
  onCaptchaChange,
  captchaResetSignal,
  loading,
  onSubmit,
}: Props) {
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <fieldset disabled={loading} className="contents">
        <div className="flex flex-col gap-1">
          <TextBox
            type="text"
            id="forgot-identifier"
            name="username"
            autoComplete="username"
            ltrInput
            placeholder="شماره تماس یا پست الکترونیکی بازیابی"
            floatingLabel="شماره تماس یا پست الکترونیکی"
            value={identifier}
            onChange={(event) => onIdentifierChange(event.target.value)}
            onBlur={(event) => onIdentifierBlur?.(event.currentTarget.value)}
            error={identifierError}
          />
          <p className="text-xs text-gray-400 dark:text-gray-500">
            همان ایمیل یا شماره‌ای که هنگام ثبت‌نام وارد کرده‌اید
          </p>
        </div>

        {captchaRequired && (
          <>
            <Captcha onChange={onCaptchaChange} resetSignal={captchaResetSignal} />
            <FieldError message={captchaError} />
          </>
        )}

        <Button type="submit" disabled={loading}>
          {loading ? 'در حال ارسال کد...' : 'ارسال کد تایید'}
        </Button>
      </fieldset>
    </form>
  );
}

export default IdentifierStep;
