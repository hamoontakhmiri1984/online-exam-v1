import Button from '../../Button/Button';
import PasswordField from '../../PasswordField/PasswordField';

type Props = {
  newPassword: string;
  newPasswordError?: string;
  onNewPasswordChange: (value: string) => void;
  confirmPassword: string;
  confirmPasswordError?: string;
  onConfirmPasswordChange: (value: string) => void;
  loading: boolean;
  onSubmit: (event: React.FormEvent) => void;
};

function NewPasswordStep({
  newPassword,
  newPasswordError,
  onNewPasswordChange,
  confirmPassword,
  confirmPasswordError,
  onConfirmPasswordChange,
  loading,
  onSubmit,
}: Props) {
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <PasswordField
        disabled={loading}
        floatingLabel
        label="رمز عبور جدید"
        id="forgot-new-password"
        name="new-password"
        autoComplete="new-password"
        autoFocus
        placeholder="حداقل ۶ کاراکتر، ترکیبی از حرف و عدد"
        value={newPassword}
        onChange={(event) => onNewPasswordChange(event.target.value)}
        error={newPasswordError}
        reserveErrorSpace
        showStrength
      />
      <PasswordField
        disabled={loading}
        floatingLabel
        label="تکرار رمز عبور جدید"
        id="forgot-confirm-password"
        name="confirm-new-password"
        autoComplete="new-password"
        placeholder="دوباره وارد کن"
        value={confirmPassword}
        onChange={(event) => onConfirmPasswordChange(event.target.value)}
        error={confirmPasswordError}
        reserveErrorSpace
      />
      <Button type="submit" disabled={loading}>
        {loading ? 'در حال ثبت...' : 'تغییر رمز عبور'}
      </Button>
    </form>
  );
}

export default NewPasswordStep;
