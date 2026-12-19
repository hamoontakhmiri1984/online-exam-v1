import { z } from 'zod';
import { detectIdentifierType } from '../lib/identifier';
import {
  isPasswordWithinBcryptLimit,
  MIN_PASSWORD_LENGTH,
  PASSWORD_REGEX,
} from '../lib/password';

const passwordMessage = 'رمز باید حداقل ۱۰ کاراکتر و ترکیبی از حرف و عدد باشد';
const passwordByteLimitMessage = 'رمز عبور نباید بیش از ۷۲ بایت در UTF-8 باشد';

// bcrypt truncates at 72 bytes, so validate the encoded byte length rather than
// JS characters.
const newPasswordSchema = z
  .string()
  .refine(
    (password) => Array.from(password).length >= MIN_PASSWORD_LENGTH,
    passwordMessage,
  )
  .refine(
    (password) => PASSWORD_REGEX.test(password),
    'رمز باید شامل حداقل یک حرف انگلیسی و یک عدد باشد',
  )
  .refine(isPasswordWithinBcryptLimit, passwordByteLimitMessage);

export const registerSchema = z
  .object({
    identifier: z.string().min(3).max(254),
    captchaId: z.string().min(1).max(64).optional(),
    captchaAnswer: z.string().min(1).max(32).optional(),

    username: z.string().min(1).max(64).optional(),

    password: newPasswordSchema.optional(),

    name: z.string().min(2).max(100).optional(),

    role: z.enum(['Student', 'Instructor']),
    legalConsent: z.literal(true, {
      error: 'برای ادامه، پذیرش شرایط استفاده و سیاست حریم خصوصی الزامی است',
    }),

    joinCode: z.string().min(1).max(20).optional(),
  })
  .superRefine((data, ctx) => {
    if (detectIdentifierType(data.identifier) === 'EMAIL' && !data.password)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['password'],
        message: 'برای ثبت‌نام با ایمیل، رمز عبور وارد کنید',
      });
  });

export const otpPurposeSchema = z.enum(['REGISTER', 'LOGIN', 'RESET_PASSWORD']);

export const otpRequestSchema = z.object({
  identifier: z.string().min(3).max(254),
  purpose: otpPurposeSchema,
  captchaId: z.string().min(1).max(64).optional(),
  captchaAnswer: z.string().min(1).max(32).optional(),
});

export const otpVerifySchema = z.object({
  identifier: z.string().min(3).max(254),
  purpose: otpPurposeSchema,
  code: z.string().regex(/^\d{6}$/, 'کد تایید باید ۶ رقم باشه'),
  rememberMe: z.boolean().optional().default(false),
  captchaId: z.string().min(1).max(64).optional(),
  captchaAnswer: z.string().min(1).max(32).optional(),
});

export const passwordLoginSchema = z.object({
  identifier: z.string().min(3).max(254),
  password: z.string().min(1).max(200),
  rememberMe: z.boolean().optional().default(false),
  captchaId: z.string().min(1).max(64).optional(),
  captchaAnswer: z.string().min(1).max(32).optional(),
});

export const resetPasswordSchema = z.object({
  resetTicket: z.string().min(10).max(2048),

  newPassword: newPasswordSchema,
});

export const googleAuthSchema = z.object({
  idToken: z.string().min(10).max(4096),
  registration: z
    .object({
      role: z.enum(['Student', 'Instructor']),
      name: z
        .string()
        .trim()
        .min(2, 'نام باید حداقل ۲ کاراکتر باشد')
        .max(100)
        .optional(),
      legalConsent: z.literal(true, {
        error: 'برای ادامه، پذیرش شرایط استفاده و سیاست حریم خصوصی الزامی است',
      }),
    })
    .optional(),
});

export const updateMeSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'نام باید حداقل ۲ کاراکتر باشه')
    .max(100, 'نام نباید بیشتر از ۱۰۰ کاراکتر باشه'),
});

export const onboardingSchema = z.object({
  organizationName: z.string().trim().min(1).max(120).optional(),
});

// Require the current password only if the account already has one.
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200).optional(),

  newPassword: newPasswordSchema,
});
