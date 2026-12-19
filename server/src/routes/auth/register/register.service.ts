import { logEvent } from '../../../lib/logger';
import { readCreationPolicy } from '../../../lib/approvalPolicy';
import { prisma } from '../../../lib/prisma';
import { CURRENT_LEGAL_DOCUMENT_VERSION } from '../../../lib/legalDocuments';
import { invalidateUserAuthCache } from '../../../lib/userAuthCache';

import {
  normalizeUsername,
  validateUsernameFormat,
  isUsernameTaken,
  suggestUsernameAlternatives,
} from '../../../lib/username';

import { hashPassword } from '../../../lib/password';
import { createOtp } from '../../../lib/otp';
import { assertOtpSendAllowed } from '../../../lib/otpAbuseGuard';
import { sendOtp } from '../../../services/otpSender';

import { notifyRoles, notifyUser } from '../../../lib/notifications';

import { AppError, badRequest } from '../../../lib/errors';

import { resolveIdentifier } from '../auth.helpers';
type RegisterData = {
  identifier: string;
  username?: string;
  password?: string;
  name?: string;
  role: 'Student' | 'Instructor';
  legalConsent: true;
  joinCode?: string;
  captchaId?: string;
  captchaAnswer?: string;
};

export async function registerUser(data: RegisterData, ip: string) {
  if (data.legalConsent !== true) {
    throw badRequest(
      'برای ادامه، پذیرش شرایط استفاده و سیاست حریم خصوصی الزامی است',
    );
  }

  const resolved = resolveIdentifier(data.identifier);

  if (!resolved) {
    throw badRequest('ایمیل یا شماره موبایل نامعتبره');
  }

  const { type, value, channel } = resolved;

  // Email registration requires a password; phone registration uses OTP.
  if (type === 'EMAIL' && !data.password) {
    throw badRequest('برای ثبت‌نام با ایمیل، رمز عبور را وارد کنید');
  }

  await assertOtpSendAllowed({
    ip,
    identifier: value,
    captchaId: data.captchaId,
    captchaAnswer: data.captchaAnswer,
  });

  const where = type === 'EMAIL' ? { email: value } : { phone: value };

  let user = await prisma.user.findFirst({
    where,
  });

  const alreadyVerified =
    type === 'EMAIL'
      ? Boolean(user?.emailVerifiedAt)
      : Boolean(user?.phoneVerifiedAt);

  if (alreadyVerified) {
    throw badRequest('این حساب قبلاً ثبت شده');
  }

  let username: string;

  if (data.username?.trim()) {
    const formatCheck = validateUsernameFormat(data.username);

    if (!formatCheck.valid) {
      throw badRequest(formatCheck.error ?? 'نام کاربری نامعتبره');
    }

    username = normalizeUsername(data.username);

    const taken = await isUsernameTaken(username, user?.id);

    if (taken) {
      const suggestions = await suggestUsernameAlternatives(data.username);

      return {
        status: 'username_taken' as const,
        message: 'این نام کاربری قبلاً گرفته شده',
        usernameSuggestions: suggestions,
      };
    }
  } else {
    const baseUsername =
      type === 'EMAIL'
        ? (value.split('@').at(0) ?? 'user')
        : `user${value.slice(-6)}`;

    const suggestions = await suggestUsernameAlternatives(baseUsername);

    username =
      suggestions.at(0) ??
      `${normalizeUsername(baseUsername)}${Date.now().toString().slice(-4)}`;
  }

  let passwordHash: string | null = null;

  // Ignore supplied passwords for phone registration.
  if (type === 'EMAIL' && data.password) {
    passwordHash = await hashPassword(data.password);
  }

  let groupId: string | null = null;

  if (data.role === 'Student' && data.joinCode?.trim()) {
    const joinCode = data.joinCode.trim().toUpperCase();

    const group = await prisma.group.findUnique({
      where: {
        joinCode,
      },
    });

    if (!group || group.approvalStatus !== 'Approved') {
      throw badRequest('کد دعوت نامعتبره');
    }

    groupId = group.id;
  }

  const isNewUser = !user;

  user = await prisma.$transaction(async (db) => {
    const policy = await readCreationPolicy(db);
    if (user)
      await db.$queryRaw`SELECT id FROM users WHERE id = ${user.id} FOR UPDATE`;
    let candidate = user
      ? await db.user.findUnique({ where: { id: user.id } })
      : null;
    // Re-registering an unverified account must not override a review decision.
    const approvalStatus =
      data.role !== 'Instructor'
        ? 'Approved'
        : candidate?.role === 'Instructor'
          ? candidate.approvalStatus
          : policy.requireInstructorApproval
            ? 'Pending'
            : 'Approved';
    if (!candidate) {
      candidate = await db.user.create({
        data: {
          username,
          usernameNormalized: normalizeUsername(username),

          name: data.name?.trim() || null,

          passwordHash,

          role: data.role,
          legalConsentAcceptedAt: new Date(),
          legalConsentVersion: CURRENT_LEGAL_DOCUMENT_VERSION,

          approvalStatus,

          ...(type === 'EMAIL'
            ? {
                email: value,
              }
            : {
                phone: value,
              }),

          ...(groupId
            ? {
                groupsMember: {
                  connect: {
                    id: groupId,
                  },
                },
              }
            : {}),
        },
      });
    } else {
      candidate = await db.user.update({
        where: {
          id: candidate.id,
        },
        data: {
          username,
          usernameNormalized: normalizeUsername(username),

          name: data.name?.trim() || candidate.name,

          // Discard any password set by an unverified registrant.
          passwordHash,

          role: data.role,
          legalConsentAcceptedAt: new Date(),
          legalConsentVersion: CURRENT_LEGAL_DOCUMENT_VERSION,

          approvalStatus,

          groupsMember: {
            set: groupId ? [{ id: groupId }] : [],
          },
        },
      });
    }
    return candidate;
  });
  await invalidateUserAuthCache(user.id);

  if (isNewUser) {
    await notifyUser(user.id, 'ثبت‌نام با موفقیت انجام شد', 'info').catch(
      (error) => {
        logEvent('error', 'notifyUser failed:', error);
      },
    );

    if (data.role === 'Instructor' && user.approvalStatus === 'Pending') {
      await notifyRoles(
        ['SuperAdmin'],
        `مدرس جدید ${user.name || user.username} منتظر تایید حساب است`,
        'people',
      ).catch((error) => {
        logEvent('error', 'notifyRoles failed:', error);
      });
    }
  }

  const { code } = await createOtp({
    identifier: value,
    channel,
    purpose: 'REGISTER',
    userId: user.id,
  });

  try {
    await sendOtp({
      identifier: value,
      channel,
      code,
    });
  } catch (error) {
    logEvent('error', 'sendOtp failed:', error);

    throw new AppError(502, 'ارسال کد تایید ناموفق بود، دوباره تلاش کن');
  }

  return {
    status: 'otp_sent' as const,
    identifier: value,
  };
}
