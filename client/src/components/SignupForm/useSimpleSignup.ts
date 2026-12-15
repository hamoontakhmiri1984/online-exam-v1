import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { register, requestOtp, verifyOtp } from '../../api/authApi';
import { useOtpCaptcha } from '../../hooks/useOtpCaptcha';
import { detectIdentifierType } from '../../utils/identifier';
import {
  validateIdentityField,
  validateLegalConsent,
} from './signup.validation';
import type { AccountRole } from './signup.types';

export default function useSimpleSignup(identifier: string) {
  const navigate = useNavigate();
  const [step, setStep] = useState<'role' | 'password' | 'otp'>('role');
  const [role, setRoleState] = useState<AccountRole | null>(null);
  const [password, setPasswordState] = useState('');
  const [code, setCodeState] = useState('');
  const [error, setError] = useState('');
  const [roleError, setRoleError] = useState('');
  const [legalConsentAccepted, setLegalConsentAcceptedState] = useState(false);
  const [legalConsentError, setLegalConsentError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [captchaError, setCaptchaError] = useState('');
  const [pendingMessage, setPendingMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendSignal, setResendSignal] = useState(0);
  const [resendAvailableAt, setResendAvailableAt] = useState(0);
  const lock = useRef(false);
  const issued = useRef('');
  const captcha = useOtpCaptcha();
  const email = detectIdentifierType(identifier) === 'EMAIL';

  function setLegalConsentAccepted(value: boolean) {
    setLegalConsentAcceptedState(value);
    if (value) setLegalConsentError('');
  }

  function requireLegalConsent() {
    const message = validateLegalConsent(legalConsentAccepted);
    setLegalConsentError(message ?? '');
    return message === null;
  }

  function setRole(value: AccountRole) {
    setRoleState(value);
    setRoleError('');
  }

  function setPassword(value: string) {
    setPasswordState(value);
    if (passwordError) {
      const invalid = validateIdentityField('password', {
        identifier,
        password: value,
        confirmPassword: value,
      });
      setPasswordError(invalid ?? '');
    }
  }

  function setCode(value: string) {
    setCodeState(value);
    if (error) setError('');
  }

  function clearFieldErrors() {
    setRoleError('');
    setPasswordError('');
    setCaptchaError('');
    setLegalConsentError('');
  }

  function back() {
    if (lock.current) return;
    setError('');
    clearFieldErrors();
    setCodeState('');
    if (step === 'otp') setStep(email ? 'password' : 'role');
    else if (step === 'password') setStep('role');
    else navigate('/login', { state: { identifier } });
  }

  async function send() {
    if (lock.current) return;
    if (!role) {
      setRoleError('نوع حساب را انتخاب کنید');
      return;
    }
    if (!requireLegalConsent()) return;

    const key = JSON.stringify([role, identifier, email ? password : '']);
    if (issued.current === key) {
      setStep('otp');
      return;
    }

    if (email) {
      const invalid = validateIdentityField('password', {
        identifier,
        password,
        confirmPassword: password,
      });
      if (invalid) {
        setPasswordError(invalid);
        return;
      }
    }

    if (!captcha.ready) {
      setCaptchaError('کد تصویر امنیتی را وارد کنید');
      return;
    }

    lock.current = true;
    setBusy(true);
    setError('');
    clearFieldErrors();
    try {
      const result = await register({
        identifier,
        role,
        legalConsent: true,
        ...(email ? { password } : {}),
        captcha: captcha.captcha ?? undefined,
      });
      captcha.afterRequest(result);
      if (result.status === 'otp_sent') {
        issued.current = key;
        setCodeState('');
        setResendSignal((x) => x + 1);
        setResendAvailableAt(Date.now() + 90_000);
        setStep('otp');
      } else if (result.captchaRequired) {
        setCaptchaError(result.message);
      } else {
        setError(result.message);
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function next() {
    if (!role) {
      setRoleError('نوع حساب را انتخاب کنید');
      return;
    }
    setRoleError('');
    setError('');
    if (!requireLegalConsent()) return;
    if (email) setStep('password');
    else void send();
  }

  async function verify(value: string) {
    if (lock.current) return;
    if (value.length !== 6) {
      setError('کد ۶ رقمی را کامل وارد کنید');
      return;
    }
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await verifyOtp(identifier, 'REGISTER', value, true);
      if (result.status === 'success') {
        navigate('/dashboard', { replace: true });
      } else if (result.status === 'pending_approval') {
        setPendingMessage(result.message);
      } else {
        setError(result.message);
        setCodeState('');
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function resend() {
    if (lock.current) return;
    if (!captcha.ready) {
      setCaptchaError('کد تصویر امنیتی را وارد کنید');
      return;
    }

    lock.current = true;
    setBusy(true);
    setError('');
    setCaptchaError('');
    try {
      const result = await requestOtp(
        identifier,
        'REGISTER',
        captcha.captcha ?? undefined,
      );
      captcha.afterRequest(result);
      if (result.status === 'sent') {
        setCodeState('');
        setResendSignal((x) => x + 1);
        setResendAvailableAt(Date.now() + 90_000);
      } else if (result.captchaRequired) {
        setCaptchaError(result.message);
      } else {
        setError(result.message);
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return {
    step,
    role,
    setRole,
    legalConsentAccepted,
    setLegalConsentAccepted,
    legalConsentError,
    password,
    setPassword,
    code,
    setCode,
    error,
    roleError,
    passwordError,
    captchaError,
    pendingMessage,
    busy,
    resendSignal,
    resendAvailableAt,
    captcha,
    back,
    next,
    send,
    verify,
    resend,
    clearCaptchaError: () => setCaptchaError(''),
  };
}
