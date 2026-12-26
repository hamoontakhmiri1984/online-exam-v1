type EntryStep = 'password' | 'otp' | 'signup';
type EntryResult = { identifier: string; next: EntryStep };
type AuthApiMock = {
  resolveAuthEntry: (identifier: string) => Promise<EntryResult>;
  requestOtp: (...args: unknown[]) => Promise<{ status: 'sent' | 'error'; message?: string }>;
  loginWithPassword: (...args: unknown[]) => Promise<never>;
  verifyOtp: (...args: unknown[]) => Promise<never>;
};
async function unexpectedAuthCall(): Promise<never> {
  throw new Error('Unexpected authentication API call in component test');
}
export const authApiMock: AuthApiMock = {
  resolveAuthEntry: async (identifier) => ({ identifier, next: 'password' }),
  requestOtp: async () => ({ status: 'sent' }),
  loginWithPassword: unexpectedAuthCall,
  verifyOtp: unexpectedAuthCall,
};
export function resetAuthApiMocks(): void {
  authApiMock.resolveAuthEntry = async (identifier) => ({ identifier, next: 'password' });
  authApiMock.requestOtp = async () => ({ status: 'sent' });
  authApiMock.loginWithPassword = unexpectedAuthCall;
  authApiMock.verifyOtp = unexpectedAuthCall;
}
export function getCurrentUser(): null { return null; }
export function resolveAuthEntry(identifier: string): Promise<EntryResult> {
  return authApiMock.resolveAuthEntry(identifier);
}
export function requestOtp(...args: unknown[]): Promise<{ status: 'sent' | 'error'; message?: string }> {
  return authApiMock.requestOtp(...args);
}
export function loginWithPassword(...args: unknown[]): Promise<never> {
  return authApiMock.loginWithPassword(...args);
}
export function verifyOtp(...args: unknown[]): Promise<never> {
  return authApiMock.verifyOtp(...args);
}
export async function getCaptcha(): Promise<{ captchaId: string; svg: string }> {
  return { captchaId: 'mock-captcha', svg: '' };
}
