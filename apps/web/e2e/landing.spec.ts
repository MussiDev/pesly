import { expect, test, type Page } from '@playwright/test';
import { catalogs } from './support/catalogs';
import { resetAttemptLimits } from './support/database';
import { emailLink } from './support/mailpit';

const PASSWORD = 'correct horse battery staple';
const es = catalogs.es;
const en = catalogs.en;

test.use({ locale: 'es-AR', timezoneId: 'America/Cordoba' });

test.beforeEach(async () => {
  await resetAttemptLimits();
});

function heading(page: Page, title: string) {
  return page.getByRole('heading', { level: 1, name: title });
}

test('an anonymous visitor finds the landing at the root, under the nonce CSP', async ({
  page,
}) => {
  const violations: string[] = [];
  page.on('console', (message) => {
    if (message.text().includes('Content Security Policy')) violations.push(message.text());
  });

  const response = await page.goto('/');

  await expect(page).toHaveURL(/\/es$/);
  expect(response?.headers()['content-security-policy']).toContain("'nonce-");
  await expect(heading(page, es.landing.hero.title)).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    'https://pesly.com.ar/es',
  );
  await expect(page.locator('link[rel="alternate"][hreflang="en"]').first()).toHaveAttribute(
    'href',
    /\/en$/,
  );
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /pesly-es/);
  expect(violations).toEqual([]);

  await page.getByRole('link', { name: es.landing.createAccount }).first().click();
  await expect(page).toHaveURL(/\/es\/register$/);
});

test('the landing is server rendered in each language', async ({ request }) => {
  for (const [locale, catalog] of [
    ['es', es],
    ['en', en],
  ] as const) {
    const html = await (await request.get(`/${locale}`)).text();
    expect(html).toContain(catalog.landing.hero.title);
  }
});

test('the installed app never opens the landing', async ({ page }) => {
  const manifest = (await (await page.request.get('/manifest.webmanifest')).json()) as {
    start_url: string;
  };

  await page.goto(manifest.start_url);

  await expect(page).toHaveURL(/\/es\/sign-in$/);
});

test('robots and sitemap answer with public addresses only', async ({ request }) => {
  const robots = await request.get('/robots.txt');
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toContain('Sitemap: https://pesly.com.ar/sitemap.xml');

  const sitemap = await request.get('/sitemap.xml');
  expect(sitemap.status()).toBe(200);
  const addresses = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    (match) => match[1],
  );
  expect(addresses).toEqual(['https://pesly.com.ar/es', 'https://pesly.com.ar/en']);

  for (const locale of ['es', 'en']) {
    expect((await request.get(`/og/pesly-${locale}.png`)).status()).toBe(200);
  }
});

test('someone with a session goes straight to the app', async ({ page }) => {
  const email = `landing-${Date.now()}@e2e.argent.test`;
  await page.goto('/es/register');
  await page.getByLabel(es.auth.fields.displayName).fill('Ana Pérez');
  await page.getByLabel(es.auth.fields.email).fill(email);
  await page.getByLabel(es.auth.fields.password).fill(PASSWORD);
  await page.getByRole('button', { name: es.auth.register.submit }).click();
  await expect(page.getByRole('heading', { name: es.auth.checkYourEmail.title })).toBeVisible();
  await page.goto((await emailLink(email, 'verify-email')).toString());
  await expect(
    page.getByRole('heading', { name: es.auth.verifyEmail.verifiedTitle }),
  ).toBeVisible();
  await page.goto('/es/sign-in');
  await page.getByLabel(es.auth.fields.email).fill(email);
  await page.getByLabel(es.auth.fields.password).fill(PASSWORD);
  await page.getByRole('button', { name: es.auth.signIn.submit }).click();
  await expect(page.getByRole('button', { name: es.auth.signOut.label })).toBeVisible();

  await page.goto('/');

  await expect(page).toHaveURL(/\/es$/);
  await expect(page.getByRole('button', { name: es.auth.signOut.label })).toBeVisible();
  await expect(heading(page, es.landing.hero.title)).toHaveCount(0);

  // Storage gone, cookies kept: the API still knows who this is.
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.reload();
  await expect(page.getByRole('button', { name: es.auth.signOut.label })).toBeVisible();
});
