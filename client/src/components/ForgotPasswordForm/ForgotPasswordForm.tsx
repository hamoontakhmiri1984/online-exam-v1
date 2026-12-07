import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import AuthBack from '../AuthBack/AuthBack';
import Button from '../Button/Button';
import StepIndicator from '../StepIndicator/StepIndicator';
import IdentifierStep from './components/IdentifierStep';
import CodeStep from './components/CodeStep';
import NewPasswordStep from './components/NewPasswordStep';
import {
  requestOtp,
  verifyResetPasswordOtp,
  resetPassword,
} from '../../api/authApi';
import { useOtpCaptcha } from '../../hooks/useOtpCaptcha';
import { OTP_CODE_LENGTH, RESEND_COOLDOWN_SECONDS } from '../../constants/otp';
import {
  detectIdentifierType,
  normalizeIdentifier,
  validateIdentifier,
} from '../../utils/identifier';
import { validateIdentityField } from '../SignupForm/signup.validation';

type Step = 'identifier' | 'code' | 'newPassword' | 'done';

const STEP_LABELS = ['شناسه', 'کد تایید', 'رمز جدید'];
const STEP_ORDER: Step[] = ['identifier', 'code', 'newPassword'];

function ForgotPasswordForm() {
  const [step, setStep] = useState<Step>('identifier');
  const location = useLocation();
  const [identifier, setIdentifier] = useState(
    typeof location.state?.identifier === 'string'
      ? location.state.identifier
      : '',
  );
  const [code, setCode] = useState('');
  const [resetTicket, setResetTicket] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const otpCaptcha = useOtpCaptcha();
  const requesting = useRef(false);
  const [error, setError] = useState('');
  const [identifierError, setIdentifierError] = useState('');
  const [codeError, setCodeError] = useState('');
  const [newPasswordError, setNewPasswordError] = useState('');
  const [confirmPasswordError, setConfirmPasswordError] = useState('');
  const [captchaError, setCaptchaError] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);
  const navigate = useNavigate();

  useEffect(() => {
    if (step !== 'code' || cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((current) => Math.max(0, current - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [step, cooldown]);

  async function handleIdentifierSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (requesting.current) return;

    const invalid = validateIdentifier(identifier);
    if (invalid) {
      setIdentifierError(invalid);
      return;
    }
    if (!otpCaptcha.ready) {
      setCaptchaError('کد تصویر امنیتی را وارد کنید');
      return;
    }

    const type = detectIdentifierType(identifier);
    if (!type) return;
    const normalized = normalizeIdentifier(identifier, type);
    setIdentifier(normalized);
    setIdentifierError('');
    setCaptchaError('');
    setError('');
    requesting.current = true;
    setLoading(true);
    try {
      const result = await requestOtp(
        normalized,
        'RESET_PASSWORD',
        otpCaptcha.captcha ?? undefined,
      );
      otpCaptcha.afterRequest(result);
      if (result.status === 'sent') {
        setCode('');
        setCodeError('');
        setCooldown(RESEND_COOLDOWN_SECONDS);
        setStep('code');
      } else if (result.captchaRequired) {
        setCaptchaError(result.message);
      } else {
        setIdentifierError(result.message);
      }
    } finally {
      requesting.current = false;
      setLoading(false);
    }
  }

  async function handleResendCode() {
    if (cooldown > 0 || requesting.current) return;
    if (!otpCaptcha.ready) {
      setCaptchaError('کد تصویر امنیتی را وارد کنید');
      return;
    }

    setError('');
    setCaptchaError('');
    requesting.current = true;
    setResending(true);
    try {
      const type = detectIdentifierType(identifier);
      if (!type) return;
      const result = await requestOtp(
        normalizeIdentifier(identifier, type),
        'RESET_PASSWORD',
        otpCaptcha.captcha ?? undefined,
      );
      otpCaptcha.afterRequest(result);
      if (result.status === 'sent') {
        setCode('');
        setCodeError('');
        setCooldown(RESEND_COOLDOWN_SECONDS);
      } else if (result.captchaRequired) {
        setCaptchaError(result.message);
      } else {
        setError(result.message);
      }
    } finally {
      requesting.current = false;
      setResending(false);
    }
  }

  async function handleCodeSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (requesting.current) return;
    if (code.length !== OTP_CODE_LENGTH) {
      setCodeError('کد ۶ رقمی ارسال‌شده را کامل وارد کنید');
      return;
    }

    setError('');
    setCodeError('');
    requesting.current = true;
    setLoading(true);
    try {
      const result = await verifyResetPasswordOtp(identifier, code);
      if (result.status === 'success') {
        setResetTicket(result.resetTicket);
        setStep('newPassword');
      } else {
        setCodeError(result.message);
      }
    } finally {
      requesting.current = false;
      setLoading(false);
    }
  }

  async function handleNewPasswordSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (requesting.current) return;

    const invalid = validateIdentityField('password', {
      password: newPassword,
      confirmPassword,
      identifier,
    });
    if (invalid) {
      setNewPasswordError(invalid);
      return;
    }
    if (!confirmPassword) {
      setConfirmPasswordError('تکرار رمز عبور را وارد کنید');
      return;
    }
    if (newPassword !== confirmPassword) {
      setConfirmPasswordError('با رمز عبور بالا یکسان نیست');
      return;
    }

    setError('');
    setNewPasswordError('');
    setConfirmPasswordError('');
    requesting.current = true;
    setLoading(true);
    try {
      const result = await resetPassword(resetTicket, newPassword);
      if (result.status === 'success') {
        setStep('done');
      } else {
        setNewPasswordError(result.message);
      }
    } finally {
      requesting.current = false;
      setLoading(false);
    }
  }

  function back() {
    if (requesting.current) return;
    setError('');
    setIdentifierError('');
    setCodeError('');
    setNewPasswordError('');
    setConfirmPasswordError('');
    setCaptchaError('');
    setCode('');
    setNewPassword('');
    setConfirmPassword('');
    if (step === 'identifier' || step === 'done') {
      navigate('/login', {
        state: {
          identifier: location.state?.identifier ?? identifier,
          step: 'password',
        },
      });
    } else if (step === 'newPassword') {
      setResetTicket('');
      setStep('code');
      setError('کد قبلی مصرف شده است؛ برای ادامه، پس از پایان شمارنده کد جدید دریافت کنید.');
    } else {
      setStep('identifier');
    }
  }

  if (step === 'done') {
    return (
      <div className="flex flex-col gap-4 text-center">
        <AuthBack onClick={back} />
        <p className="text-sm text-gray-700 dark:text-gray-200 bg-brand-50 dark:bg-brand-950/30 border border-brand-100 dark:border-brand-900 rounded-lg px-3 py-3">
          رمز عبورت با موفقیت عوض شد. حالا می‌تونی با رمز جدید وارد بشی
        </p>
        <Button type="button" onClick={() => navigate('/login')}>
          رفتن به صفحه‌ی ورود
        </Button>
      </div>
    );
  }

  const wizardIndex = STEP_ORDER.indexOf(step);

  return (
    <div className="flex flex-col gap-5">
      <AuthBack onClick={back} disabled={loading || resending} />

      <StepIndicator steps={STEP_LABELS} currentIndex={wizardIndex} />

      {error && (
        <p
          role="alert"
          className="text-danger-600 dark:text-danger-400 text-sm bg-danger-50 dark:bg-danger-950/40 border border-danger-100 dark:border-danger-900 rounded-lg px-3 py-2"
        >
          {error}
        </p>
      )}

      {step === 'identifier' && (
        <IdentifierStep
          identifier={identifier}
          onIdentifierChange={(value) => {
            setIdentifier(value);
            if (identifierError) setIdentifierError(validateIdentifier(value) ?? '');
          }}
          identifierError={identifierError}
          onIdentifierBlur={(value) => setIdentifierError(validateIdentifier(value) ?? '')}
          captcha={otpCaptcha.captcha}
          captchaRequired={otpCaptcha.required}
          captchaError={captchaError}
          onCaptchaChange={(value) => {
            otpCaptcha.setCaptcha(value);
            if (value) setCaptchaError('');
          }}
          captchaResetSignal={otpCaptcha.resetSignal}
          loading={loading}
          onSubmit={handleIdentifierSubmit}
        />
      )}

      {step === 'code' && (
        <CodeStep
          identifier={identifier}
          code={code}
          onCodeChange={(value) => {
            setCode(value);
            if (codeError) setCodeError('');
          }}
          error={codeError}
          cooldown={cooldown}
          captcha={otpCaptcha.captcha}
          captchaRequired={otpCaptcha.required}
          captchaError={captchaError}
          onCaptchaChange={(value) => {
            otpCaptcha.setCaptcha(value);
            if (value) setCaptchaError('');
          }}
          captchaResetSignal={otpCaptcha.resetSignal}
          resending={resending}
          onResend={() => void handleResendCode()}
          loading={loading}
          onSubmit={handleCodeSubmit}
          onBack={() => {
            setError('');
            setCodeError('');
            setCode('');
            setStep('identifier');
          }}
        />
      )}

      {step === 'newPassword' && (
        <NewPasswordStep
          newPassword={newPassword}
          newPasswordError={newPasswordError}
          onNewPasswordChange={(value) => {
            setNewPassword(value);
            if (newPasswordError) {
              const validation = validateIdentityField('password', {
                password: value,
                confirmPassword,
                identifier,
              });
                setNewPasswordError(validation ?? '');
            }
            if (confirmPasswordError) {
              setConfirmPasswordError(
                confirmPassword
                  ? confirmPassword === value
                    ? ''
                    : 'با رمز عبور بالا یکسان نیست'
                  : 'تکرار رمز عبور را وارد کنید',
              );
            }
          }}
          confirmPassword={confirmPassword}
          confirmPasswordError={confirmPasswordError}
          onConfirmPasswordChange={(value) => {
            setConfirmPassword(value);
            if (confirmPasswordError) {
              setConfirmPasswordError(
                value === newPassword
                  ? ''
                  : value
                    ? 'با رمز عبور بالا یکسان نیست'
                    : 'تکرار رمز عبور را وارد کنید',
              );
            }
          }}
          loading={loading}
          onSubmit={handleNewPasswordSubmit}
        />
      )}
    </div>
  );
}

export default ForgotPasswordForm;
