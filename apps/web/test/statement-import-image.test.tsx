// @vitest-environment happy-dom
import type { CreditCardResponse } from '@pesly/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StatementImportContainer } from '../src/features/credit-cards/containers/statement-import-container';
import {
  macroResumenLines,
  RESUMEN_DETAIL_ROWS,
} from '../src/features/credit-cards/statement-import/macro-resumen-fixture';
import { readPageImages } from '../src/features/credit-cards/statement-import/read-page-images';
import { StatementParseError } from '../src/features/credit-cards/statement-import/statement-types';
import { category, page, uuid } from './support/category-fixtures';
import { CATALOGS, renderApp, stubApi } from './support/render-app';

// A PDF without text: recognition needs a real browser (covered end to end).
vi.mock('../src/features/credit-cards/statement-import/extract-pdf-lines', () => ({
  extractPdfLines: vi.fn(() => Promise.resolve([])),
}));
vi.mock('../src/features/credit-cards/statement-import/read-page-images', () => ({
  readPageImages: vi.fn(),
}));

const read = vi.mocked(readPageImages);
const t = CATALOGS.es.creditCards.import;

const ID = '3f0c1a52-6a43-4e0e-9a33-6f1f2b5d7a10';
const card: CreditCardResponse = {
  id: ID,
  name: 'Visa',
  closingDay: 24,
  dueDay: 5,
  arsAccountId: '11111111-1111-4111-8111-111111111111',
  usdAccountId: '22222222-2222-4222-8222-222222222222',
  debitArsAccountId: null,
  debitUsdAccountId: null,
  reminderDays: 3,
  createdAt: '2026-10-01T12:00:00.000Z',
};

async function choose() {
  const stub = stubApi({
    [`GET /credit-cards/${ID}`]: { status: 200, body: card },
    'GET /categories?kind=expense&archived=false&limit=100': page([
      category({ id: uuid(11), kind: 'expense', name: 'Comida' }),
    ]),
  });
  renderApp(<StatementImportContainer cardId={ID} />, { locale: 'es' });
  const input = await screen.findByLabelText<HTMLInputElement>(t.file.label);
  await userEvent.upload(input, new File(['%PDF'], 'a.pdf', { type: 'application/pdf' }));
  return stub;
}

const imageLines = (detail = RESUMEN_DETAIL_ROWS) => ({
  lines: macroResumenLines(detail),
  image: 'data:image/png;base64,AA==',
});

const confirm = () => screen.getByRole('button', { name: t.review.confirm });
const posts = (calls: { method: string }[]) => calls.filter((call) => call.method === 'POST');

beforeEach(() => {
  read.mockReset();
});

describe('importing a statement read from an image', () => {
  it('shows an editable review first and calls nothing until it is confirmed', async () => {
    read.mockResolvedValue(imageLines());
    const { calls } = await choose();

    expect(await screen.findByRole('heading', { name: t.review.title })).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(posts(calls)).toHaveLength(0);

    await userEvent.click(confirm());
    expect(await screen.findByRole('table', { name: t.preview.caption })).toBeTruthy();
    expect(screen.getByText(t.review.readFromImage)).toBeTruthy();
    expect(posts(calls)).toHaveLength(1);
  });

  it('blocks a reading that does not reconcile, shows the difference and unblocks once fixed', async () => {
    read.mockResolvedValue(
      imageLines(RESUMEN_DETAIL_ROWS.map((row) => row.replace('12,50', '12,58'))),
    );
    await choose();

    await screen.findByRole('heading', { name: t.review.title });
    expect(confirm()).toHaveProperty('disabled', true);
    expect(screen.getByRole('alert').textContent).toMatch(/0,08/);

    const line = screen.getByRole('group', { name: t.review.line.replace('{number}', '4') });
    const amount = within(line).getByLabelText(t.preview.amount);
    await userEvent.clear(amount);
    await userEvent.type(amount, '12,50');
    expect(confirm()).toHaveProperty('disabled', false);
  });

  it('asks for what could not be read instead of guessing it', async () => {
    read.mockResolvedValue(
      imageLines(RESUMEN_DETAIL_ROWS.map((row) => row.replace('11 Enero', '81 Enero'))),
    );
    await choose();

    await screen.findByRole('heading', { name: t.review.title });
    expect(confirm()).toHaveProperty('disabled', true);
    const line = screen.getByRole('group', { name: t.review.line.replace('{number}', '2') });
    await userEvent.type(within(line).getByLabelText(t.preview.date), '2026-01-11');
    expect(confirm()).toHaveProperty('disabled', false);
  });

  it('makes the person acknowledge lines it did not understand', async () => {
    read.mockResolvedValue(imageLines([...RESUMEN_DETAIL_ROWS, 'renglon ilegible']));
    await choose();

    await screen.findByRole('heading', { name: t.review.title });
    expect(screen.getByText('renglon ilegible')).toBeTruthy();
    expect(confirm()).toHaveProperty('disabled', true);
    await userEvent.click(screen.getByLabelText(t.review.unreadChecked));
    expect(confirm()).toHaveProperty('disabled', false);
  });

  it('lets a missed row be added and a wrong one removed', async () => {
    read.mockResolvedValue(
      imageLines(RESUMEN_DETAIL_ROWS.filter((row) => !row.includes('SELLOS'))),
    );
    await choose();

    await screen.findByRole('heading', { name: t.review.title });
    await userEvent.click(screen.getByRole('button', { name: t.review.add }));
    const line = screen.getByRole('group', { name: t.review.line.replace('{number}', '4') });
    await userEvent.type(within(line).getByLabelText(t.preview.date), '2026-03-20');
    await userEvent.type(within(line).getByLabelText(t.preview.descriptionColumn), 'Sellos');
    await userEvent.type(within(line).getByLabelText(t.preview.amount), '12,50');
    expect(confirm()).toHaveProperty('disabled', false);

    await userEvent.click(within(line).getByRole('button', { name: t.review.remove }));
    expect(confirm()).toHaveProperty('disabled', true);
  });

  it('shows the progress and lets the reading be cancelled', async () => {
    let signal: AbortSignal | undefined;
    read.mockImplementation((_data, options) => {
      signal = options?.signal;
      options?.onProgress?.(0.5);
      return new Promise((_, reject) => {
        options?.signal?.addEventListener('abort', () => {
          reject(new StatementParseError('cancelled'));
        });
      });
    });
    await choose();

    const bar = await screen.findByRole('progressbar', { name: t.ocr.label });
    expect(bar).toHaveProperty('value', 0.5);
    await userEvent.click(screen.getByRole('button', { name: t.ocr.cancel }));
    expect(signal?.aborted).toBe(true);
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByText(t.errors.cancelled)).toBeNull();
  });

  it('says clearly when the recognition fails', async () => {
    read.mockRejectedValue(new StatementParseError('ocrFailed'));
    await choose();
    expect(await screen.findByText(t.errors.ocrFailed)).toBeTruthy();
  });
});
