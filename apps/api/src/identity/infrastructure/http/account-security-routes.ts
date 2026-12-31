import {
  changePasswordRequestSchema,
  deviceSessionParamsSchema,
  deviceSessionsResponseSchema,
  emptyRequestSchema,
  userAgentHeadersSchema,
} from '@pesly/shared';
import { Router, type RequestHandler } from 'express';
import { validate } from '../../../shared/http/validate';
import type { Logger } from '../../../shared/logging/logger';
import type { ChangePassword } from '../../application/change-password';
import type { DeviceSessions } from '../../application/device-sessions';
import { InvalidCredentials, Unauthenticated } from '../../domain/errors';
import { clearSessionCookies, isSessionOnly, setSessionCookies } from './session-cookies';

export interface AccountSecurityRoutesDependencies {
  changePassword: ChangePassword;
  deviceSessions: DeviceSessions;
  requireSession: RequestHandler;
  logger: Logger;
}

/**
 * `POST /auth/password/change`, `GET /auth/sessions`, `DELETE /auth/sessions/:id` and
 * `POST /auth/sessions/end-others` for signed-in users. Outcomes are logged with ids only, never a
 * password or what the browser calls itself.
 */
export function createAccountSecurityRoutes({
  changePassword,
  deviceSessions,
  requireSession,
  logger,
}: AccountSecurityRoutesDependencies): Router {
  const router = Router();

  router.post(
    '/auth/password/change',
    requireSession,
    validate(
      { body: changePasswordRequestSchema, headers: userAgentHeadersSchema },
      async ({ body, headers }, { res, auth, ip, requestId, cookies }) => {
        // The guard guarantees it; checked again so a missing middleware fails closed.
        if (!auth) throw new Unauthenticated();
        const context = { requestId, ip, userId: auth.userId, sessionId: auth.sessionId };
        const { session } = await changePassword
          .execute({
            userId: auth.userId,
            currentPassword: body.currentPassword,
            newPassword: body.newPassword,
            ip,
            userAgent: headers['user-agent'],
          })
          .catch((error: unknown) => {
            if (error instanceof InvalidCredentials)
              logger.info(context, 'password change refused');
            throw error;
          });
        logger.info({ ...context, newSessionId: session?.sessionId ?? null }, 'password changed');
        // Every earlier session is over: without a new one the user signs in again.
        if (session) {
          setSessionCookies(res, session, { sessionOnly: isSessionOnly(cookies) });
        } else {
          clearSessionCookies(res);
        }
        res.status(204).end();
      },
    ),
  );

  router.get(
    '/auth/sessions',
    requireSession,
    validate({ response: deviceSessionsResponseSchema }, async (_input, { res, auth }) => {
      if (!auth) throw new Unauthenticated();
      const sessions = await deviceSessions.list(auth.userId, auth.sessionId);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ sessions });
    }),
  );

  router.delete(
    '/auth/sessions/:id',
    requireSession,
    validate(
      { params: deviceSessionParamsSchema },
      async ({ params }, { res, auth, ip, requestId }) => {
        if (!auth) throw new Unauthenticated();
        await deviceSessions.end(auth.userId, params.id);
        logger.info(
          { requestId, ip, userId: auth.userId, familyId: params.id },
          'session ended by its owner',
        );
        res.status(204).end();
      },
    ),
  );

  router.post(
    '/auth/sessions/end-others',
    requireSession,
    validate({ body: emptyRequestSchema }, async (_input, { res, auth, ip, requestId }) => {
      if (!auth) throw new Unauthenticated();
      await deviceSessions.endOthers(auth.userId, auth.sessionId);
      logger.info({ requestId, ip, userId: auth.userId }, 'other sessions ended');
      res.status(204).end();
    }),
  );

  return router;
}
