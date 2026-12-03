export type WizardStep = 'role' | 'identity';

export type SignupStep = WizardStep | 'otp';

export type AccountRole = 'Student' | 'Instructor';

export const WIZARD_LABELS = ['نوع حساب', 'اطلاعات'];

export const WIZARD_ORDER: WizardStep[] = ['role', 'identity'];

export { MIN_PASSWORD_LENGTH, PASSWORD_REGEX } from '../../utils/passwordPolicy';
