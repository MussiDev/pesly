import { z } from 'zod';
import { passwordSchema } from './credentials';

export const USER_AGENT_MAX_LENGTH = 300;

/** What a browser calls itself, kept on the session it starts so its owner can recognise it. */
export const userAgentHeadersSchema = z.object({
  'user-agent': z
    .string()
    .optional()
    .transform((value) => value?.slice(0, USER_AGENT_MAX_LENGTH)),
});

/** One signed-in browser. `id` names the whole chain of rotated sessions, not a token. */
export const deviceSessionSchema = z.object({
  id: z.uuid(),
  userAgent: z.string().nullable(),
  signedInAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime(),
  current: z.boolean(),
});

export type DeviceSession = z.infer<typeof deviceSessionSchema>;

/** `GET /auth/sessions`. */
export const deviceSessionsResponseSchema = z.object({ sessions: z.array(deviceSessionSchema) });

export type DeviceSessionsResponse = z.infer<typeof deviceSessionsResponseSchema>;

/** `DELETE /auth/sessions/:id`. */
export const deviceSessionParamsSchema = z.object({ id: z.uuid() });

/**
 * `POST /auth/password/change`. The minimum length is left to the API's domain rule
 * (`PASSWORD_TOO_SHORT`).
 */
export const changePasswordRequestSchema = z
  .object({ currentPassword: passwordSchema, newPassword: passwordSchema })
  .refine((value) => value.currentPassword !== value.newPassword, {
    path: ['newPassword'],
    message: 'must differ from the current password',
  });

export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;
