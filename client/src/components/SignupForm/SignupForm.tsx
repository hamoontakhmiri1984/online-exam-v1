import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import AuthBack from '../AuthBack/AuthBack';
import Captcha from '../Captcha/Captcha';
import Button from '../Button/Button';
import PasswordField from '../PasswordField/PasswordField';
import IdentifierSummary from '../LoginForm/IdentifierSummary';
import RoleStep from './RoleStep';
import OtpStep from './OtpStep';
import useSimpleSignup from './useSimpleSignup';
import FieldError from '../FieldError/FieldError';
import {
  detectIdentifierType,
  normalizeIdentifier,
} from '../../utils/identifier';

export default function SignupForm() {
  const location = useLocation();
  const identifier =
    typeof location.state?.identifier === 'string'
      ? location.state.identifier
      : '';
  const type = detectIdentifierType(identifier);
  return type ? (
    <SimpleSignup
      key={identifier}
      identifier={normalizeIdentifier(identifier, type)}
    />
  ) : (
    <Navigate to="/login" replace />
  );
}

function SimpleSignup({ identifier }: { identifier: string }) {
  const navigate = useNavigate();
  const form = useSimpleSignup(identifier);
  const consentField = (
    <div className="space-y-1.5">
      <div className="flex items-start gap-2 text-sm leading-6 text-gray-600 dark:text-gray-300">
        <input
          id="signup-legal-consent"
          type="checkbox"
          required
          checked={form.legalConsentAccepted}
          disabled={form.busy}
          onChange={(event) => form.setLegalConsentAccepted(event.target.checked)}
          aria-invalid={form.legalConsentError ? true : undefined}
          aria-describedby={form.legalConsentError ? 'signup-consent-error' : undefined}
          className="mt-1 h-4 w-4 shrink-0 rounded border-gray-300 text-violet-600 accent-violet-600 focus:ring-violet-500 dark:border-gray-600"
        />
        <label htmlFor="signup-legal-consent">
          شرایط استفاده و سیاست حریم خصوصی را خوانده‌ام و می‌پذیرم.
        </label>
      </div>
      <div className="flex gap-3 pr-6 text-xs">
        <Link
          to="/terms"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-violet-700 underline underline-offset-2 dark:text-violet-300"
        >
          مطالعه شرایط استفاده
        </Link>
        <Link
          to="/privacy"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-violet-700 underline underline-offset-2 dark:text-violet-300"
        >
          مطالعه سیاست حریم خصوصی
        </Link>
      </div>
      <FieldError id="signup-consent-error" message={form.legalConsentError} />
    </div>
  );
  const captcha = form.captcha.required ? (
    <Captcha
      onChange={(value) => {
        form.captcha.setCaptcha(value);
        if (value) form.clearCaptchaError();
      }}
      resetSignal={form.captcha.resetSignal}
    />
  ) : null;

  if (form.pendingMessage)
    return (
      <div className="space-y-4">
        <p role="status">{form.pendingMessage}</p>
        <Button type="button" onClick={() => navigate('/login')}>
          بازگشت به ورود
        </Button>
      </div>
    );

  return (
    <div className="space-y-4">
      <AuthBack onClick={form.back} disabled={form.busy} />
      {form.step !== 'otp' && (
        <IdentifierSummary
          identifier={identifier}
          disabled={form.busy}
          onEdit={() => navigate('/login', { state: { identifier } })}
        />
      )}
      {form.error && form.step !== 'otp' && (
        <p role="alert" className="text-sm text-danger-600 dark:text-danger-400">
          {form.error}
        </p>
      )}
      {form.step === 'role' && (
        <fieldset disabled={form.busy} className="space-y-4">
          {captcha}
          <FieldError message={form.captchaError} />
          <RoleStep
            role={form.role}
            onRoleChange={form.setRole}
            onNext={form.next}
            loading={form.busy}
            error={form.roleError}
          >
            {consentField}
          </RoleStep>
        </fieldset>
      )}
      {form.step === 'password' && (
        <form
          className="space-y-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.send();
          }}
        >
          <PasswordField
            floatingLabel
            id="signup-password"
            label="رمز عبور"
            placeholder="رمز عبور"
            value={form.password}
            onChange={(event) => form.setPassword(event.target.value)}
            autoComplete="new-password"
            showRequirements
            showStrength
            disabled={form.busy}
            error={form.passwordError}
            reserveErrorSpace
          />
          {captcha}
          <FieldError message={form.captchaError} />
          {consentField}
          <Button type="submit" disabled={form.busy}>
            {form.busy ? 'در حال ارسال…' : 'دریافت کد تأیید ایمیل'}
          </Button>
        </form>
      )}
      {form.step === 'otp' && (
        <OtpStep
          identifier={identifier}
          code={form.code}
          error={form.error}
          loading={form.busy}
          resending={false}
          resendSignal={form.resendSignal}
          resendAvailableAt={form.resendAvailableAt}
          captchaSlot={
            <>
              {captcha}
              <FieldError message={form.captchaError} />
            </>
          }
          onCodeChange={(value) => {
            form.setCode(value);
            if (value.length === 6 && !form.captcha.required) {
              void form.verify(value);
            }
          }}
          onBack={form.back}
          onResend={() => void form.resend()}
          onSubmit={(event) => {
            event.preventDefault();
            void form.verify(form.code);
          }}
        />
      )}
    </div>
  );
}
