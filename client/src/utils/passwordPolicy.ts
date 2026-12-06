export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_BYTES = 72;

export const PASSWORD_REGEX = new RegExp(
  `^(?=.*[A-Za-z])(?=.*[0-9]).{${MIN_PASSWORD_LENGTH},}$`,
);

export function passwordByteLength(password: string): number {
  return new TextEncoder().encode(password).length;
}

export function isPasswordWithinByteLimit(password: string): boolean {
  return passwordByteLength(password) <= MAX_PASSWORD_BYTES;
}

export function passwordCharacterLength(password: string): number {
  return Array.from(password).length;
}

export function isPasswordPolicyValid(password: string): boolean {
  return (
    passwordCharacterLength(password) >= MIN_PASSWORD_LENGTH &&
    PASSWORD_REGEX.test(password) &&
    isPasswordWithinByteLimit(password)
  );
}
