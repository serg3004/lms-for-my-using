import { z } from 'zod';
import type { UserRole } from '@lms/shared/types/api';
import { helperPrefsSchema } from '@lms/shared/helper';

/** The password rules (length, letters and digits, name and e-mail, common and recent passwords) live in common/password-policy.ts and are applied by the services. */
export const newPasswordSchema = z.string().min(1).max(255);

export const userRoleSchema: z.ZodType<UserRole> = z.enum(['learner', 'instructor', 'mentor', 'manager', 'admin']);

const organizationLoginSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$|^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
  .transform((organizationId) => organizationId.toLowerCase());

export const loginSchema = z.object({
  organizationId: organizationLoginSchema,
  email: z.string().trim().email().max(320).transform((email) => email.toLowerCase()),
  password: z.string().min(1).max(255),
});

/** Stage 27.19: the second step of sign-in: the challenge given after the password and the code (or a recovery code). */
export const twoFactorLoginSchema = z.object({
  challengeToken: z.string().min(20).max(2000),
  code: z.string().trim().min(6).max(20),
}).strict();
export const twoFactorChallengeSchema = z.object({ challengeToken: z.string().min(20).max(2000) }).strict();
export const twoFactorCodeSchema = z.object({ code: z.string().trim().min(6).max(20) }).strict();
export const twoFactorPasswordSchema = z.object({ password: z.string().min(1).max(255) }).strict();

/** PR 501: sign-in without email: the number and the last name select the account, the password decides. */
export const employeeLoginSchema = z.object({
  organizationId: organizationLoginSchema,
  employeeNumber: z.string().trim().min(1).max(80),
  /** Full name as on the ID document (last, first, middle name); the last name alone is still accepted. */
  lastName: z.string().trim().min(1).max(240),
  password: z.string().min(1).max(255),
}).strict();

export const activationQrSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  kind: z.enum(['personal', 'shared']),
}).strict();

/** PR 505: the code shown as a QR and the secret the device keeps are 32 random bytes in base64url. */
/** Stage 27.21: the account owner enters another space of the account. */
export const switchOrganizationSchema = z.object({ organizationId: z.guid() });

export const viewAsStartSchema = z.object({ userId: z.guid() }).strict();
export const qrCodeSchema = z.object({ code: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }).strict();
/** PR 506: the token on the badge and the PIN (4 to 6 digits). The PIN is optional on the first scan: the answer says whether one is needed. */
export const badgeLoginSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  pin: z.string().regex(/^\d{4,6}$/).optional(),
}).strict();
export const badgePinSchema = z.object({ pin: z.string().regex(/^\d{4,6}$/) }).strict();
export const qrPollSchema = z.object({ pollToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }).strict();

/** PR 501: a person without a mailbox confirms who they are and sets the first password. */
export const identityActivationSchema = z.object({
  organizationId: organizationLoginSchema,
  employeeNumber: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  firstName: z.string().trim().min(1).max(80),
  middleName: z.string().trim().max(80).optional(),
  password: newPasswordSchema,
  qr: activationQrSchema.optional(),
}).strict();

export const passwordResetRequestSchema = z.object({
  // Same short name or ID as the sign-in form.
  organizationId: organizationLoginSchema,
  email: z.string().trim().email().max(320).transform((email) => email.toLowerCase()),
});

export const passwordResetConfirmSchema = z.object({
  token: z.string().trim().min(32).max(512),
  password: newPasswordSchema,
});

export const invitationAcceptSchema = z.object({
  token: z.string().trim().min(32).max(512),
  password: newPasswordSchema,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(255),
  newPassword: newPasswordSchema,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const passwordResetAcceptedSchema = z.object({
  accepted: z.literal(true),
});

export const supportedLocaleSchema = z.enum(['ru', 'en', 'kk', 'zh']);
/** The language and, since stage 27.20, the helper choice of the person; at least one of them. */
export const updatePreferencesSchema = z.object({
  locale: supportedLocaleSchema.optional(),
  helper: helperPrefsSchema.optional(),
  avatarColor: z.number().int().min(0).max(7).optional(),
}).strict().refine((value) => value.locale !== undefined || value.helper !== undefined || value.avatarColor !== undefined, { message: 'Nothing to change' });

export const currentUserSchema = z.object({
  id: z.guid(),
  organizationId: z.guid(),
  email: z.string().email(),
  firstName: z.string(),
  lastName: z.string(),
  middleName: z.string().nullable(),
  position: z.string().nullable(),
  shift: z.string().nullable(),
  phone: z.string().nullable(),
  status: z.enum(['active', 'invited', 'suspended', 'archived']),
  /** Stage 28.9: the right of «Роли и права» this request uses beyond what the person's roles give by default. */
  givenRight: z.string().optional(),
  locale: z.string(),
  timezone: z.string(),
  /** Stage 28.10: the colour the person chose for their avatar circle. */
  avatarColor: z.number().int().min(0).max(7).nullable().optional(),
  /** PR 489: set by a temporary password; until the user sets their own, only changing it and signing out work. */
  mustChangePassword: z.boolean(),
  /** PR 506: set only for a kiosk session opened by a badge. */
  kiosk: z.boolean().optional(),
  /** PR 507: set only for an outside inspector: what the account may be shown, and until when. */
  inspector: z.object({ visible: z.array(z.string()), accessUntil: z.string() }).optional(),
  /** Stage 27.7: set only while an administrator looks at this person's screens (view only). */
  viewAs: z.object({ actorId: z.guid(), actorName: z.string() }).optional(),
  roles: z.array(userRoleSchema),
  /** Plan 28.12: set when a member of staff is answered as a learner, for a request from the user portal. */
  portal: z.boolean().optional(),
  /** Stage 27.20: the helper, click effect and sound the person chose; absent = the defaults. */
  helper: helperPrefsSchema.optional(),
});

export const loginResponseSchema = z.object({
  accessToken: z.string().min(1),
  tokenType: z.literal('Bearer'),
  csrfToken: z.string().min(1).optional(),
  user: currentUserSchema,
});

export type LoginInput = z.infer<typeof loginSchema>;
export type EmployeeLoginInput = z.infer<typeof employeeLoginSchema>;
export type IdentityActivationInput = z.infer<typeof identityActivationSchema>;
export type LoginIdentityInput = Pick<LoginInput, 'organizationId' | 'email'>;
export type PasswordResetRequestInput = z.infer<typeof passwordResetRequestSchema>;
export type PasswordResetConfirmInput = z.infer<typeof passwordResetConfirmSchema>;
export type InvitationAcceptInput = z.infer<typeof invitationAcceptSchema>;
export type UpdatePreferencesInput = z.infer<typeof updatePreferencesSchema>;
export type CurrentUser = z.infer<typeof currentUserSchema>;
export type { UserRole } from '@lms/shared/types/api';

/** Stage 28.10: «Sign in with Google». */
export const googleLoginSchema = z.object({ organizationId: z.string().trim().min(1).max(200), idToken: z.string().min(20).max(4096), nonce: z.string().min(16).max(128) }).strict();
export type GoogleLoginInput = z.infer<typeof googleLoginSchema>;
export const googleSettingsSchema = z.object({ clientId: z.union([z.literal(''), z.string().trim().max(200).regex(/^[\w-]+\.apps\.googleusercontent\.com$/)]) }).strict();
