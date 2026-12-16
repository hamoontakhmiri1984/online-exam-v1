import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { googleLogin } from '../../api/authApi';
import Button from '../Button/Button';
import GoogleSignInButton from '../GoogleSignInButton/GoogleSignInButton';
import { validateLegalConsent } from '../SignupForm/signup.validation';

type Props = {
  onSuccess: (completed: boolean) => void;
  onFlowChange: (active: boolean) => void;
};

// Keep the Google credential in memory only; the server verifies it again on account creation.
export default function GoogleAccess({ onSuccess, onFlowChange }: Props) {
  const [credential, setCredential] = useState('');
  const [role, setRole] = useState<'Student' | 'Instructor'>('Student');
  const [legalConsentAccepted, setLegalConsentAccepted] = useState(false);
  const [legalConsentError, setLegalConsentError] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef(false);

  async function submit(token: string, register = false) {
    if (request.current) return;
    request.current = true;
    setBusy(true);
    setError('');
    onFlowChange(true);
    let keepOpen = Boolean(credential);
    try {
      const result = await googleLogin(
        token,
        register ? { role, legalConsent: true } : undefined,
      );
      if (result.status === 'success')
        onSuccess(result.user.onboardingCompleted);
      else if (result.status === 'registration_required') {
        setCredential(token);
        keepOpen = true;
      } else if (result.status === 'pending_approval') {
        setPending(result.message);
        setCredential('');
        keepOpen = true;
      } else setError(result.message);
    } finally {
      request.current = false;
      setBusy(false);
      onFlowChange(keepOpen);
    }
  }
  function reset() {
    if (request.current) return;
    setCredential('');
    setError('');
    setPending('');
    setLegalConsentAccepted(false);
    setLegalConsentError('');
    onFlowChange(false);
  }
  return (
    <div className="flex flex-col gap-4" aria-busy={busy}>
      {error && (
        <p
          role="alert"
          className="text-sm text-danger-600 dark:text-danger-400"
        >
          {error}
        </p>
      )}
      {pending ? (
        <>
          <p role="status" className="text-sm text-gray-700 dark:text-gray-200">
            {pending}
          </p>
          <Button type="button" onClick={reset}>
            بازگشت به ورود
          </Button>
        </>
      ) : credential ? (
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            const consentError = validateLegalConsent(legalConsentAccepted);
            if (consentError) {
              setLegalConsentError(consentError);
              return;
            }
            void submit(credential, true);
          }}
        >
          <p className="text-sm text-gray-600 dark:text-gray-300">
            ایمیل شما با گوگل تأیید شد. نوع حساب را انتخاب کنید.
          </p>
          <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
            <fieldset className="flex gap-4 text-sm text-gray-700 dark:text-gray-200">
              <legend className="mb-2">نوع حساب</legend>
              <label>
                <input
                  type="radio"
                  name="google-role"
                  checked={role === 'Student'}
                  onChange={() => setRole('Student')}
                />{' '}
                کارآموز
              </label>
              <label>
                <input
                  type="radio"
                  name="google-role"
                  checked={role === 'Instructor'}
                  onChange={() => setRole('Instructor')}
                />{' '}
                مدرس
              </label>
            </fieldset>
            <div className="space-y-1.5">
              <div className="flex items-start gap-2 text-sm leading-6 text-gray-600 dark:text-gray-300">
                <input
                  id="google-signup-legal-consent"
                  type="checkbox"
                  required
                  checked={legalConsentAccepted}
                  disabled={busy}
                  onChange={(event) => {
                    setLegalConsentAccepted(event.target.checked);
                    if (event.target.checked) setLegalConsentError('');
                  }}
                  aria-invalid={legalConsentError ? true : undefined}
                  aria-describedby={legalConsentError ? 'google-signup-consent-error' : undefined}
                  className="mt-1 h-4 w-4 shrink-0 accent-violet-600 focus:ring-violet-500"
                />
                <label htmlFor="google-signup-legal-consent">
                  شرایط استفاده و سیاست حریم خصوصی را می‌پذیرم.
                </label>
              </div>
              <div className="flex flex-wrap gap-3 pr-6 text-xs">
                <Link to="/terms" target="_blank" rel="noopener noreferrer" className="font-semibold text-violet-700 underline dark:text-violet-300">
                  مطالعه شرایط استفاده
                </Link>
                <Link to="/privacy" target="_blank" rel="noopener noreferrer" className="font-semibold text-violet-700 underline dark:text-violet-300">
                  مطالعه سیاست حریم خصوصی
                </Link>
              </div>
              {legalConsentError && (
                <p id="google-signup-consent-error" role="alert" className="text-xs text-danger-600 dark:text-danger-400">
                  {legalConsentError}
                </p>
              )}
            </div>
            <Button type="submit" disabled={busy}>
              {busy ? 'در حال ساخت حساب…' : 'ادامه'}
            </Button>
            <button
              type="button"
              onClick={reset}
              className="text-sm text-brand-ink"
            >
              بازگشت
            </button>
          </fieldset>
        </form>
      ) : busy ? (
        <p role="status" className="text-sm text-gray-600 dark:text-gray-300">
          در حال بررسی حساب گوگل…
        </p>
      ) : (
        <GoogleSignInButton
          onCredential={(token) => void submit(token)}
          onError={() => setError('ورود با گوگل ناموفق بود؛ دوباره تلاش کنید')}
        />
      )}
    </div>
  );
}
