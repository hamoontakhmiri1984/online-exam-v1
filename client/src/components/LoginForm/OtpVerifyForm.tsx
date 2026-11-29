import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { verifyOtp, type CaptchaAnswer } from '../../api/authApi';
import { OTP_CODE_LENGTH } from '../../constants/otp';
import { formatCountdown } from '../../utils/formatCountdown';
import Button from '../Button/Button';
import OtpInput from '../OtpInput/OtpInput';
import AuthBack from '../AuthBack/AuthBack';
import IdentifierSummary from './IdentifierSummary';
import FieldError from '../FieldError/FieldError';

type Props = {
  identifier: string;
  rememberMe: boolean;
  onSuccess: (completed: boolean) => void;
  onBack?: () => void;
  onEdit: () => void;
  onPassword: () => void;
  sent: boolean;
  sending: boolean;
  cooldown: number;
  sendError: string;
  onResend: () => void;
  captchaSlot?: ReactNode;
  captchaRequired?: boolean;
  captcha?: CaptchaAnswer | null;
  onVerifyFailed?: (captchaRequired: boolean) => void;
};

export default function OtpVerifyForm({
  identifier,
  rememberMe,
  onSuccess,
  onBack,
  onEdit,
  onPassword,
  sent,
  sending,
  cooldown,
  sendError,
  onResend,
  captchaSlot,
  captchaRequired = false,
  captcha = null,
  onVerifyFailed,
}: Props) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [captchaError, setCaptchaError] = useState('');
  const [loading, setLoading] = useState(false);
  const [inputKey, setInputKey] = useState(0);
  const pending = useRef(false);
  const busy = loading || sending;
  const waitingToResend = cooldown > 0;
  const resendCountdown = waitingToResend && (
    <>ارسال مجدد در <bdi dir="ltr">{formatCountdown(cooldown)}</bdi></>
  );

  async function verify(value: string) {
    if (pending.current || sending || !sent || value.length !== OTP_CODE_LENGTH)
      return;
    if (captchaRequired && !captcha) {
      setCaptchaError('ابتدا کد تصویر امنیتی را وارد کنید');
      return;
    }

    pending.current = true;
    setLoading(true);
    setError('');
    setCaptchaError('');
    let signedIn = false;
    try {
      const result = await verifyOtp(
        identifier,
        'LOGIN',
        value,
        rememberMe,
        captcha ?? undefined,
      );
      if (result.status === 'success') {
        onSuccess(result.user.onboardingCompleted);
        signedIn = true;
        return;
      }

      const captchaProblem =
        result.status === 'error' && Boolean(result.captchaRequired);
      if (captchaProblem) setCaptchaError(result.message);
      else setError(result.message);
      onVerifyFailed?.(captchaProblem);
      if (!captchaProblem) {
        setCode('');
        setInputKey((current) => current + 1);
      }
    } finally {
      if (!signedIn) {
        pending.current = false;
        setLoading(false);
      }
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (code.length !== OTP_CODE_LENGTH) {
      setError('کد ۶ رقمی را کامل وارد کنید');
      return;
    }
    void verify(code);
  }

  function resend() {
    if (pending.current || busy || waitingToResend) return;
    setCode('');
    setError('');
    setCaptchaError('');
    setInputKey((current) => current + 1);
    onResend();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <AuthBack onClick={onBack ?? onEdit} disabled={busy} />
      <IdentifierSummary
        identifier={identifier}
        onEdit={onEdit}
        disabled={busy}
      />
      <p
        role="status"
        className="text-center text-sm text-gray-600 dark:text-gray-300"
      >
        {sending
          ? 'در حال ارسال کد تأیید…'
          : waitingToResend
            ? 'برای درخواست دوبارهٔ کد، تا پایان شمارش معکوس صبر کنید.'
            : sent
              ? 'اگر این حساب وجود داشته باشد، کد تأیید برای آن ارسال می‌شود.'
              : 'کد هنوز ارسال نشده است. دوباره تلاش کنید یا با رمز عبور وارد شوید.'}
      </p>
      {sendError && (
        <p
          role="alert"
          className="rounded-lg bg-danger-50 px-3 py-2 text-sm text-danger-600 dark:bg-danger-950/40 dark:text-danger-400"
        >
          {sendError}
        </p>
      )}
      {sent && (
        <>
          <h2 className="text-center text-base font-bold text-gray-800 dark:text-white">
            کد تأیید را وارد کنید
          </h2>
          <OtpInput
            key={inputKey}
            value={code}
            length={OTP_CODE_LENGTH}
            disabled={busy}
            error={Boolean(error)}
            errorMessage={error}
            onChange={(value) => {
              setCode(value);
              if (error) setError('');
              if (captchaError) setCaptchaError('');
              if (value.length === OTP_CODE_LENGTH && !captchaRequired) {
                void verify(value);
              }
            }}
          />
        </>
      )}
      {captchaSlot}
      {captchaSlot && <FieldError message={captchaError} />}
      {!sent ? (
        <Button type="button" onClick={resend} disabled={busy || waitingToResend}>
          {resendCountdown || 'ارسال کد تأیید'}
        </Button>
      ) : (
        <>
          <button
            type="button"
            onClick={resend}
            disabled={busy || waitingToResend}
            className="text-sm text-brand-600 disabled:opacity-50 dark:text-brand-400"
          >
            {resendCountdown || 'ارسال مجدد کد'}
          </button>
          <Button
            type="submit"
            disabled={
              busy ||
              code.length !== OTP_CODE_LENGTH ||
              (captchaRequired && !captcha)
            }
          >
            {loading ? 'در حال ورود…' : 'تأیید و ورود'}
          </Button>
        </>
      )}
      <button
        type="button"
        onClick={onPassword}
        disabled={busy}
        className="text-sm text-brand-600 disabled:opacity-50 dark:text-brand-400"
      >
        ورود با رمز عبور
      </button>
    </form>
  );
}
