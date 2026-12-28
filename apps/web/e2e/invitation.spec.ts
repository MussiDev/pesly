import { expect, test } from '@playwright/test';
import { PASSWORD, registerAndVerify, signIn, uniqueEmail } from './support/accounts';
import { catalogs } from './support/catalogs';
import { resetAttemptLimits } from './support/database';
import { createGroup, createInvitationLink, signedInUser } from './support/groups';
import { emailLink } from './support/mailpit';

const es = catalogs.es;

test.use({ locale: 'es-AR', timezoneId: 'America/Cordoba' });

test.beforeEach(async () => {
  await resetAttemptLimits();
});

for (const [label, viewport] of [
  ['phone', { width: 390, height: 844 }],
  ['desktop', { width: 1280, height: 800 }],
] as const) {
  test(`an invitation opened without a session survives registration and verification, ${label} (P-02)`, async ({
    browser,
  }) => {
    const options = { locale: 'es-AR', timezoneId: 'America/Cordoba', viewport };
    const owner = await browser.newContext(options);
    const visitor = await browser.newContext(options);
    try {
      const ownerPage = await owner.newPage();
      await signedInUser(ownerPage, 'invite-owner');
      const groupId = await createGroup(ownerPage, 'Casa de playa');
      const link = await createInvitationLink(ownerPage);
      const token = new URL(link).hash.replace('#token=', '');

      const page = await visitor.newPage();
      const requested: string[] = [];
      visitor.on('request', (request) => requested.push(request.url()));
      await page.goto(link);
      await expect(page).toHaveURL(/\/es\/sign-in$/);
      await expect(page.getByText(es.auth.invitation.title)).toBeVisible();

      await page.goto('/es/register');
      await expect(page.getByText(es.auth.invitation.title)).toBeVisible();
      const email = uniqueEmail('invited');
      await page.getByLabel(es.auth.fields.displayName).fill('Bruno Gómez');
      await page.getByLabel(es.auth.fields.email).fill(email);
      await page.getByLabel(es.auth.fields.password).fill(PASSWORD);
      await page.getByRole('button', { name: es.auth.register.submit }).click();
      await expect(page.getByRole('heading', { name: es.auth.checkYourEmail.title })).toBeVisible();

      // The email link opens in another tab of the same browser.
      const emailTab = await visitor.newPage();
      await emailTab.goto((await emailLink(email, 'verify-email')).toString());
      await expect(
        emailTab.getByRole('heading', { name: es.auth.verifyEmail.verifiedTitle }),
      ).toBeVisible();
      await emailTab.goto('/es/sign-in');
      await emailTab.getByLabel(es.auth.fields.email).fill(email);
      await emailTab.getByLabel(es.auth.fields.password).fill(PASSWORD);
      await emailTab.getByRole('button', { name: es.auth.signIn.submit }).click();

      // Nothing is joined until the person says so.
      await expect(emailTab).toHaveURL(/\/es\/groups\/join$/);
      await emailTab.getByRole('button', { name: es.groups.join.join.accept }).click();
      await expect(emailTab).toHaveURL(new RegExp(`/es/groups/${groupId}$`));
      await expect(
        emailTab.getByRole('heading', { level: 1, name: 'Casa de playa' }),
      ).toBeVisible();
      expect(
        await emailTab.evaluate(() => window.localStorage.getItem('pesly.pendingInvitation')),
      ).toBeNull();
      // The token never left in an address: fragments are not part of a request URL.
      expect(requested.filter((url) => url.split('#')[0]?.includes(token))).toEqual([]);
    } finally {
      await owner.close();
      await visitor.close();
    }
  });

  test(`an invitation opened without a session is resumed after signing in, ${label} (P-02)`, async ({
    browser,
  }) => {
    const options = { locale: 'es-AR', timezoneId: 'America/Cordoba', viewport };
    const owner = await browser.newContext(options);
    const member = await browser.newContext(options);
    const visitor = await browser.newContext(options);
    try {
      const ownerPage = await owner.newPage();
      await signedInUser(ownerPage, 'invite-owner');
      const groupId = await createGroup(ownerPage, 'Casa de playa');
      const link = await createInvitationLink(ownerPage);
      const email = uniqueEmail('invite-member');
      await registerAndVerify(await member.newPage(), email, 'Carla Díaz');

      const page = await visitor.newPage();
      await page.goto(link);
      await expect(page).toHaveURL(/\/es\/sign-in$/);
      await expect(page.getByText(es.auth.invitation.title)).toBeVisible();
      await signIn(page, email);

      await expect(page).toHaveURL(/\/es\/groups\/join$/);
      await page.getByRole('button', { name: es.groups.join.join.accept }).click();
      await expect(page).toHaveURL(new RegExp(`/es/groups/${groupId}$`));
    } finally {
      await owner.close();
      await member.close();
      await visitor.close();
    }
  });
}
