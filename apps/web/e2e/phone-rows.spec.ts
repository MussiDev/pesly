import type { DashboardResponse } from '@pesly/shared';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { signIn } from './support/accounts';
import { resetAttemptLimits } from './support/database';
import { readyDashboard } from './support/dashboard-fixtures';
import {
  es,
  expectReady,
  horizontalOverflow,
  seedDashboardUser,
  stubDashboard,
} from './support/dashboard';

// Rows with a name beside an amount, on a phone, with the data that breaks them: long names,
// amounts in the millions, two currencies and enlarged text.

test.use({ locale: 'es-AR', timezoneId: 'America/Cordoba' });

const WIDTHS = [320, 360, 390, 430] as const;
const t = es.dashboard.toPay;

type Upcoming = DashboardResponse['upcoming'];

let email = '';

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  await resetAttemptLimits();
  const page = await browser.newPage({ locale: 'es-AR', timezoneId: 'America/Cordoba' });
  email = await seedDashboardUser(page, 'phone-rows');
  await page.close();
});

test.beforeEach(async () => {
  await resetAttemptLimits();
});

/** Statements as the API sends them: one entry per currency, with the same statement. */
function statements(): Upcoming {
  const base = readyDashboard().upcoming.find((item) => item.kind === 'card_statement');
  if (base === undefined) throw new Error('The dashboard fixture has no card statement');
  const statement = (
    id: number,
    name: string,
    currency: 'ARS' | 'USD',
    amount: string,
  ): Upcoming[number] => ({
    ...base,
    statementId: `5d2e8f10-7a3b-4c91-8e24-1f6a9b0c3d5${String(id)}`,
    name,
    currency,
    amount,
  });
  return [
    statement(1, 'Mercado Pago', 'ARS', '1702149'),
    statement(2, 'Tarjeta Santander', 'ARS', '131309042'),
    statement(2, 'Tarjeta Santander', 'USD', '6298'),
    statement(3, 'Tarjeta Provincia Internacional', 'ARS', '1234567890'),
    statement(3, 'Tarjeta Provincia Internacional', 'USD', '1234598'),
  ];
}

/**
 * The words of a row that are cut in two lines. Only a plain space separates words: an amount and
 * its currency sign are joined by a non-breaking one, so they count as one.
 */
function cutWords(row: Locator): Promise<string[]> {
  return row.evaluate((element) => {
    const cut: string[] = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      if (node.parentElement?.closest('.sr-only')) continue;
      for (const word of (node.textContent ?? '').matchAll(/[^ \n]+/g)) {
        const range = document.createRange();
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].length);
        const tops = [...range.getClientRects()].map((rect) => Math.round(rect.top));
        if (tops.length > 0 && Math.max(...tops) - Math.min(...tops) > 4) cut.push(word[0]);
      }
    }
    return cut;
  });
}

async function setTextSize(page: Page, percent: number): Promise<void> {
  await page.evaluate((size) => {
    document.documentElement.style.fontSize = `${String(size)}%`;
  }, percent);
}

for (const width of WIDTHS) {
  test(`the payments of the week keep names, dates and amounts whole at ${String(width)} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await stubDashboard(page, { upcoming: statements(), actions: [] });
    await signIn(page, email);
    await expectReady(page);

    const rows = page.getByRole('list', { name: t.title }).getByRole('listitem');
    await expect(rows).toHaveCount(3);
    for (const percent of [100, 150]) {
      await setTextSize(page, percent);
      for (const row of await rows.all()) {
        expect(await cutWords(row), `${String(percent)}% text`).toEqual([]);
        await expect(row.getByRole('link', { name: t.record })).toBeVisible();
        // The whole "Vence el 3 ene" in one line of text.
        const due = row.getByText(/^Vence el /);
        const lines = await due.evaluate(
          (element) =>
            element.getBoundingClientRect().height /
            Number.parseFloat(getComputedStyle(element).lineHeight),
        );
        expect(Math.round(lines)).toBe(1);
      }
      expect(await horizontalOverflow(page), `${String(percent)}% text`).toBeLessThanOrEqual(0);
    }
  });
}

test('the bottom bar covers the home indicator area of an installed app', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await stubDashboard(page, { upcoming: statements() });
  await signIn(page, email);
  await expectReady(page);
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: 34 } });

  const bar = page.locator('[data-slot="bottom-nav"]');
  await expect
    .poll(() => bar.evaluate((element) => getComputedStyle(element).paddingBottom))
    .toBe('34px');
  // What is painted, and what takes a tap, just above the bottom edge of the screen.
  const strip = await page.evaluate(() => {
    const top = document.elementFromPoint(innerWidth / 2, innerHeight - 10);
    return {
      inBar: top?.closest('[data-slot="bottom-nav"]') !== null,
      background: top === null ? '' : getComputedStyle(top).backgroundColor,
    };
  });
  expect(strip.inBar).toBe(true);
  expect(strip.background).not.toBe('rgba(0, 0, 0, 0)');
});

test('the movements keep long notes, tags and amounts inside a phone', async ({ page }) => {
  await signIn(page, email);
  await expect(page).toHaveURL(/\/es$/);
  // The real answer with difficult text; everything else of the screen stays real.
  await page.route(
    (url) => url.pathname === '/movements' && url.port !== new URL(page.url()).port,
    async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      const response = await route.fetch();
      const body = (await response.json()) as { items: Record<string, unknown>[] };
      await route.fulfill({
        response,
        json: {
          ...body,
          items: body.items.map((item) => ({
            ...item,
            note: 'Compra Independencia',
            amount: '3060000042',
            tags: ['VACACIONES EN LA COSTA FAMILIA'],
          })),
        },
      });
    },
  );

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/es/movements?period=all');
    const rows = page.locator('[data-slot="ledger-row"]').filter({ hasText: 'Independencia' });
    await expect(rows.first()).toBeVisible();
    for (const row of await rows.all()) {
      expect(await cutWords(row), `${String(width)} px`).toEqual([]);
    }
    expect(await horizontalOverflow(page), `${String(width)} px`).toBeLessThanOrEqual(0);
  }
});
