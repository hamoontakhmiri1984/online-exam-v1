import bcrypt from 'bcrypt';

const SALT_ROUNDS = 12;

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_BCRYPT_PASSWORD_BYTES = 72;
export const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*[0-9]).+$/;

export function passwordCharacterLength(password: string): number {
  return Array.from(password).length;
}

export function isPasswordWithinBcryptLimit(password: string): boolean {
  return Buffer.byteLength(password, 'utf8') <= MAX_BCRYPT_PASSWORD_BYTES;
}

export function isPasswordValid(password: string): boolean {
  return (
    passwordCharacterLength(password) >= MIN_PASSWORD_LENGTH &&
    PASSWORD_REGEX.test(password) &&
    isPasswordWithinBcryptLimit(password)
  );
}

export async function hashPassword(plain: string): Promise<string> {
  if (!isPasswordWithinBcryptLimit(plain)) {
    throw new RangeError('Password exceeds bcrypt 72-byte UTF-8 limit');
  }
  return bcrypt.hash(plain, SALT_ROUNDS);
}

export async function verifyPassword(
  plain: string,
  hash: string,
): Promise<boolean> {
  // Preserve login compatibility for legacy hashes; all new hashes are byte-limited above.
  return bcrypt.compare(plain, hash);
}

// Perform a dummy bcrypt comparison for absent accounts or passwords.
let dummyHash: Promise<string> | null = null;

export async function verifyAgainstDummy(plain: string): Promise<void> {
  dummyHash ??= bcrypt.hash(
    'timing-equalizer-not-a-real-password',
    SALT_ROUNDS,
  );
  await bcrypt.compare(plain, await dummyHash);
}
