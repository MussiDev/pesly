import { DEFAULT_CATEGORIES, defaultCategoryName } from '@pesly/shared';
import { expect, test, type Page } from '@playwright/test';
import writeExcelFile from 'write-excel-file/node';
import { catalogs } from './support/catalogs';
import { resetAttemptLimits } from './support/database';
import { emailLink } from './support/mailpit';
import { openCardSettings } from './support/rows';
import { resetNewUserDefaults } from './support/onboarding';

const PASSWORD = 'correct horse battery staple';
const es = catalogs.es;
const t = es.creditCards;

test.use({ locale: 'es-AR', timezoneId: 'America/Cordoba' });

/** A fresh address per test: the e2e database and the Mailpit inbox persist across runs. */
function uniqueEmail(label: string): string {
  return `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@e2e.argent.test`;
}

async function signedInUser(page: Page, label: string): Promise<void> {
  const email = uniqueEmail(label);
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
  await resetNewUserDefaults(page, email);
  await page.goto('/es/sign-in');
  await page.getByLabel(es.auth.fields.email).fill(email);
  await page.getByLabel(es.auth.fields.password).fill(PASSWORD);
  await page.getByRole('button', { name: es.auth.signIn.submit }).click();
  await expect(page).toHaveURL(/\/es$/);
}

const EXPENSE_CATEGORY = (() => {
  const entry = DEFAULT_CATEGORIES.find(
    (item) => item.kind === 'expense' && item.parentKey === null,
  );
  if (entry === undefined) throw new Error('No default expense category');
  return defaultCategoryName(entry.key, 'es');
})();

const pad = (n: number) => String(n).padStart(2, '0');
const dmy = (date: Date) =>
  `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/${String(date.getUTCFullYear())}`;

/** A synthetic statement that closed last month, in the layout of the bank export. */
async function statementFile(): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  const now = new Date();
  const closing = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 24));
  const due = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 5));
  const early = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 3));
  const later = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 12));
  const rows: (string | null)[][] = [
    ['Movimientos del resumen'],
    ['Tarjeta Visa Crédito terminada en 1234'],
    ['Fecha de cierre', 'Fecha de vencimiento'],
    [dmy(closing), dmy(due)],
    ['Total a pagar'],
    ['$1.011,00', 'U$S5,00'],
    ['Pago de tarjeta y devoluciones'],
    ['Fecha', 'Descripción', 'Cuotas', 'Comprobante', 'Monto en pesos', 'Monto en dólares'],
    [dmy(early), 'Su pago en pesos', '', '-', '$-100,00', null],
    ['Tarjeta de Persona Ejemplo - 9999'],
    ['Fecha', 'Descripción', 'Cuotas', 'Comprobante', 'Monto en pesos', 'Monto en dólares'],
    [dmy(early), 'Tienda de ejemplo', '2 de 6', '000111*', '$600,00', null],
    [dmy(later), 'Kiosco de ejemplo', '', '000222*', '$400,00', null],
    [dmy(later), 'Servicio de ejemplo', '', '000333K', null, 'U$S5,00'],
    ['Total de Visa Crédito terminada en 9999', null, null, null, '$1.000,00', 'U$S5,00'],
    ['Otros conceptos'],
    ['Descripción', 'Monto en pesos'],
    ['Impuesto de ejemplo', '$11,00'],
  ];
  const buffer = await writeExcelFile(
    rows.map((row) => row.map((value) => (value === null ? null : { value }))),
  ).toBuffer();
  return {
    name: 'resumen-ejemplo.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer,
  };
}

test.beforeEach(async () => {
  await resetAttemptLimits();
});

test('imports a statement file once, marks it as paid, and restarts the card to import it again', async ({
  page,
}) => {
  await signedInUser(page, 'card-import');

  await page.goto('/es/cards/new');
  await page.getByLabel(t.form.name).fill('Visa');
  await page.getByLabel(t.form.closingDay).fill('24');
  await page.getByLabel(t.form.dueDay).fill('5');
  await page.getByRole('button', { name: t.form.submit }).click();
  await expect(page).toHaveURL(/\/es\/cards$/);
  const href = await page
    .getByRole('listitem', { name: 'Visa', exact: true })
    .getByRole('link')
    .getAttribute('href');
  const cardId = /\/cards\/([^/?#]+)/.exec(href ?? '')?.[1];
  if (cardId === undefined) throw new Error('No card id in the link');

  const file = await statementFile();
  const chooseFile = async () => {
    await page.goto(`/es/cards/${cardId}/import`);
    await expect(page.getByText(t.import.file.hint)).toBeVisible();
    await page.getByLabel(t.import.file.label).setInputFiles(file);
    await expect(page.getByRole('table', { name: t.import.preview.caption })).toBeVisible();
  };
  const importFile = async () => {
    await chooseFile();
    await page.getByLabel(t.import.category.label).selectOption({ label: EXPENSE_CATEGORY });
    await page.getByRole('button', { name: /^Importar \d+ líneas$/ }).click();
    await expect(page.getByRole('heading', { name: t.import.result.title })).toBeVisible();
  };

  await importFile();
  await expect(page.getByText(/Se agregaron 4 líneas/)).toBeVisible();

  await chooseFile();
  await expect(page.getByText(t.import.allImported)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Importar 0 líneas' })).toBeDisabled();

  // Marks the statement as paid before Pesly, then restarts the card from it and loads it again.
  await page.goto(`/es/cards/${cardId}`);
  const statement = page.getByRole('listitem').filter({ hasText: '1.011' });
  await statement.getByRole('button', { name: /como ya pagado$/ }).click();
  await statement.getByRole('button', { name: t.detail.settleSubmit }).click();
  await expect(statement).toContainText(t.detail.paymentStatus.paid);

  await openCardSettings(page);
  await page.getByRole('button', { name: t.restart.title }).click();
  await page.getByLabel(t.restart.from, { exact: true }).selectOption({ label: t.restart.whole });
  await expect(page.getByText('3 gastos', { exact: true })).toBeVisible();
  await expect(page.getByText('1 compra en cuotas', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: t.restart.submit }).click();
  await expect(page.getByText(t.restart.done)).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText('1.011');

  await importFile();
  await expect(page.getByText(/Se agregaron 4 líneas/)).toBeVisible();

  // Sad path: a file that is not a spreadsheet is refused before any request.
  await page.goto(`/es/cards/${cardId}/import`);
  await page.getByLabel(t.import.file.label).setInputFiles({
    name: 'notas.xlsx',
    mimeType: 'text/plain',
    buffer: Buffer.from('not a spreadsheet'),
  });
  await expect(page.getByText(t.import.errors.unreadable)).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
});

/** Rows of a synthetic statement in the image layout, at their x position in a 915 px page. */
const PICTURE_ROWS: readonly (readonly [string, number])[][] = [
  [
    ['CIERRE 20 Mar 26  VENCIMIENTO 13 Abr 26', 420],
    ['Sucursal de ejemplo', 10],
  ],
  [['Fecha Comprobante Referencia', 30]],
  [
    ['SALDO ANTERIOR', 180],
    ['1.500,44', 620],
    ['0,00', 760],
  ],
  [
    ['12 Marzo 26 SU PAGO EN PESOS', 30],
    ['1.500,44-', 620],
  ],
  [
    ['11 Enero 26 4321987 * TIENDA EJEMPLO C.13/16', 130],
    ['2517,41', 620],
  ],
  [
    ['TARJETA 1234 Total Consumos de PERSONA DE PRUEBA', 130],
    ['2517,41 *', 620],
  ],
  [
    ['19 Marzo 26 IMPUESTO DE SELLOS', 30],
    ['12,53', 620],
  ],
  [['Cuotas a vencer:', 10]],
  [['Saldo Actual $ 2.529,94   U$S 0,00', 420]],
];

/**
 * A PDF made only of two page pictures, like the one Banco Macro generates: one screenshot sliced
 * in two, with a line cut in half by the page break.
 */
async function picturePdf(page: Page): Promise<Buffer> {
  const slices = await page.evaluate((rows) => {
    const whole = document.createElement('canvas');
    whole.width = 915;
    whole.height = 400;
    const context = whole.getContext('2d');
    if (context === null) throw new Error('No canvas');
    context.fillStyle = 'white';
    context.fillRect(0, 0, whole.width, whole.height);
    context.fillStyle = '#333';
    context.font = 'bold 15px "Courier New", monospace';
    rows.forEach((row, index) => {
      for (const [text, x] of row) context.fillText(text, x, 30 + index * 30);
    });
    // The cut goes through the middle of the purchase row.
    const cut = 30 + 4 * 30 - 5;
    const parts: [number, number][] = [
      [0, cut],
      [cut, whole.height - cut],
    ];
    return parts.map(([top, height]) => {
      const slice = document.createElement('canvas');
      slice.width = whole.width;
      slice.height = height;
      slice.getContext('2d')?.drawImage(whole, 0, -top);
      return {
        width: slice.width,
        height: slice.height,
        jpeg: slice.toDataURL('image/jpeg', 0.95).split(',')[1] ?? '',
      };
    });
  }, PICTURE_ROWS);

  const objects: Buffer[] = [];
  const add = (head: string, stream?: Buffer) => {
    const body = stream
      ? Buffer.concat([Buffer.from(`${head}\nstream\n`), stream, Buffer.from('\nendstream')])
      : Buffer.from(head);
    objects.push(body);
    return objects.length;
  };
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add('<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >>');
  for (const [index, slice] of slices.entries()) {
    const first = 3 + index * 3;
    const width = 580;
    const height = (width * slice.height) / slice.width;
    add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${String(first + 1)} 0 R` +
        ` /Resources << /XObject << /I ${String(first + 2)} 0 R >> >> >>`,
    );
    const draw = Buffer.from(
      `q ${String(width)} 0 0 ${String(height)} 10 ${String(832 - height)} cm /I Do Q`,
    );
    add(`<< /Length ${String(draw.length)} >>`, draw);
    const jpeg = Buffer.from(slice.jpeg, 'base64');
    add(
      `<< /Type /XObject /Subtype /Image /Width ${String(slice.width)} /Height ${String(slice.height)}` +
        ` /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${String(jpeg.length)} >>`,
      jpeg,
    );
  }
  const parts = [Buffer.from('%PDF-1.4\n')];
  const offsets: number[] = [];
  let at = parts[0]?.length ?? 0;
  objects.forEach((body, index) => {
    const object = Buffer.concat([
      Buffer.from(`${String(index + 1)} 0 obj\n`),
      body,
      Buffer.from('\nendobj\n'),
    ]);
    offsets.push(at);
    at += object.length;
    parts.push(object);
  });
  const table = offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  parts.push(
    Buffer.from(
      `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n${table}` +
        `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(at)}\n%%EOF`,
    ),
  );
  return Buffer.concat(parts);
}

test('reads a statement that is only pictures on the device, reviews it and imports it', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(180_000);
  await signedInUser(page, 'card-image');
  await page.goto('/es/cards/new');
  await page.getByLabel(t.form.name).fill('Visa');
  await page.getByLabel(t.form.closingDay).fill('20');
  await page.getByLabel(t.form.dueDay).fill('13');
  await page.getByRole('button', { name: t.form.submit }).click();
  await expect(page).toHaveURL(/\/es\/cards$/);
  await page.getByRole('listitem', { name: 'Visa', exact: true }).getByRole('link').click();
  await expect(page).toHaveURL(/\/es\/cards\/[^/]+$/);
  const cardUrl = page.url();

  const buffer = await picturePdf(page);
  // Everything the recognition loads or sends stays with the app and its API.
  const origins = new Set<string>();
  const violations: string[] = [];
  page.context().on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http')) origins.add(url.origin);
  });
  page.on('console', (message) => {
    if (/Content Security Policy/i.test(message.text())) violations.push(message.text());
  });

  await page.goto(`${cardUrl}/import`);
  await expect(page.getByText(t.import.file.hint)).toBeVisible();
  await page
    .getByLabel(t.import.file.label)
    .setInputFiles({ name: 'resumen.pdf', mimeType: 'application/pdf', buffer });

  await expect(page.getByRole('heading', { name: t.import.review.title })).toBeVisible({
    timeout: 120_000,
  });
  await expect(page.getByRole('group', { name: /^Línea/ })).toHaveCount(3);
  // The review exists because recognition can be wrong; a font with a dotted zero makes it so.
  await page.getByLabel(t.import.review.totalUSD).fill('0,00');
  await expect(page.getByText(t.import.review.reconciled)).toBeVisible();
  await page.getByRole('button', { name: t.import.review.confirm }).click();
  await page.getByLabel(t.import.category.label).selectOption({ label: EXPENSE_CATEGORY });
  await page.getByRole('button', { name: /^Importar \d+ líneas$/ }).click();
  await expect(page.getByRole('heading', { name: t.import.result.title })).toBeVisible();

  expect(
    [...origins].filter((origin) => origin !== new URL(baseURL ?? '').origin).length,
  ).toBeLessThan(2);
  expect(violations).toEqual([]);
});
