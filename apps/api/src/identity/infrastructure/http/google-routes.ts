import {
  googleCallbackQuerySchema,
  googleStartQuerySchema,
  userAgentHeadersSchema,
} from '@pesly/shared';
import { Router } from 'express';
import { validate } from '../../../shared/http/validate';
import type { Logger } from '../../../shared/logging/logger';
import type { CompleteGoogleSignIn } from '../../application/complete-google-sign-in';
import { OAUTH_STATE_TTL_MS, type StartGoogleSignIn } from '../../application/start-google-sign-in';
import { DEFAULT_LANGUAGE, type Language } from '../../domain/account-defaults';
import { GOOGLE_CALLBACK_PATH } from '../security/google-oidc-identity-provider';
import {
  clearSessionOnlyCookie,
  isSessionOnly,
  OAUTH_BINDING_COOKIE,
  OAUTH_BINDING_COOKIE_OPTIONS,
  setDeletionGrantCookie,
  setSessionCookies,
  setSignInChallengeCookie,
} from './session-cookies';

export interface GoogleRoutesDependencies {
  startGoogleSignIn: StartGoogleSignIn;
  completeGoogleSignIn: CompleteGoogleSignIn;
  /** Every redirect back to the web app is built from here, never from a query value (R-30). */
  webBaseUrl: string;
  logger: Logger;
}

/**
 * `GET /auth/google/start` and `GET /auth/google/callback`. Both are top-level navigations, so
 * every outcome is a redirect; failures all look the same to the browser (R-29). Logs carry the
 * user id and the failure reason, never the code, state, binding, tokens or email.
 */
export function createGoogleRoutes({
  startGoogleSignIn,
  completeGoogleSignIn,
  webBaseUrl,
  logger,
}: GoogleRoutesDependencies): Router {
  const router = Router();
  const base = webBaseUrl.replace(/\/+$/, '');
  const failureUrl = (language: Language) => `${base}/${language}/sign-in?error=google_failed`;
  const deletionScreen = (language: Language, reauth: 'ready' | 'failed') =>
    `${base}/${language}/settings/delete-account?reauth=${reauth}`;

  router.get(
    '/auth/google/start',
    validate({ query: googleStartQuerySchema }, async ({ query }, { res, ip, requestId }) => {
      const result = await startGoogleSignIn.execute({ ...query, ip });
      if (result.outcome === 'failed') {
        logger.warn({ requestId, ip, reason: result.reason }, 'google sign-in start refused');
        res.redirect(failureUrl(result.language));
        return;
      }
      logger.info({ requestId, ip }, 'google sign-in started');
      res.cookie(OAUTH_BINDING_COOKIE, result.binding, {
        ...OAUTH_BINDING_COOKIE_OPTIONS,
        maxAge: OAUTH_STATE_TTL_MS,
      });
      res.redirect(result.authorizationUrl);
    }),
  );

  router.get(
    GOOGLE_CALLBACK_PATH,
    validate(
      { query: googleCallbackQuerySchema, headers: userAgentHeadersSchema },
      async ({ query, headers }, { res, cookies, ip, requestId }) => {
        // Single use whatever the outcome, an unexpected fault included: cleared before any work.
        res.clearCookie(OAUTH_BINDING_COOKIE, OAUTH_BINDING_COOKIE_OPTIONS);
        const result = await completeGoogleSignIn.execute({
          params: query,
          binding: cookies[OAUTH_BINDING_COOKIE],
          userAgent: headers['user-agent'],
        });
        if (result.outcome === 'failed') {
          // Only a consumed delete_account state is sent back to the delete-account screen (A-11).
          if (result.purpose === 'delete_account') {
            logger.warn(
              { requestId, ip, reason: result.reason },
              'deletion re-authentication failed',
            );
            res.redirect(deletionScreen(result.language ?? DEFAULT_LANGUAGE, 'failed'));
            return;
          }
          logger.warn({ requestId, ip, reason: result.reason }, 'google sign-in failed');
          res.redirect(failureUrl(result.language ?? DEFAULT_LANGUAGE));
          return;
        }
        if (result.outcome === 'deletion_grant_issued') {
          logger.info(
            { requestId, ip, userId: result.userId },
            'deletion re-authentication grant issued',
          );
          // The grant travels in its cookie, never in the URL (A-6).
          setDeletionGrantCookie(res, result.token);
          res.redirect(deletionScreen(result.language, 'ready'));
          return;
        }
        // Google sign-in has no "remember me": a flag left by an earlier sign-in does not apply.
        if (isSessionOnly(cookies)) clearSessionOnlyCookie(res);
        if (result.outcome === 'second_factor_required') {
          logger.info(
            { requestId, ip, userId: result.user.id, via: result.via },
            'google sign-in needs a second factor',
          );
          // Set on the callback response like the session cookies; no session exists yet.
          setSignInChallengeCookie(res, result.challengeToken);
          res.redirect(`${base}/${result.user.language}/sign-in/second-factor`);
          return;
        }
        const { user, session, via } = result;
        logger.info(
          { requestId, ip, userId: user.id, sessionId: session.sessionId, via },
          'google sign-in succeeded',
        );
        setSessionCookies(res, session);
        // A new account goes straight to recording its first expense (P-07).
        const next = via === 'created' ? '/movements/new?type=expense' : '';
        res.redirect(`${base}/${user.language}${next}`);
      },
    ),
  );

  return router;
}
