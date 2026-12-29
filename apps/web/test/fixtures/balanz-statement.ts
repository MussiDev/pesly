/**
 * A synthetic Balanz "Resumen de cuenta" with the layout of the real one and invented data only.
 * Total: 310 (Cedears) + 1,100 (Fondos) + 300,000 pesos / 1,000 + 40 + 5 cable * 1,100 / 1,000
 * = 1,755.50, printed as USD 1.755.
 */
export type StatementCell = readonly [text: string, x: number];
export type StatementPage = readonly (readonly StatementCell[])[];

const chrome: StatementPage = [
  [['BALANZ', 560]],
  [['F U L L   I N V E S T M E N T   H O U S E', 480]],
  [['Posición consolidada por concertación', 14]],
];
const footer: readonly StatementCell[] = [['BALANZ CAPITAL | Calle Inventada 100 | CABA', 22]];
const account: StatementPage = [
  [
    ['Cuenta', 41],
    ['PERSONA INVENTADA', 202],
    ['Fecha resumen', 300],
    ['15/03/2026', 457],
  ],
  [
    ['N° Comitente', 41],
    ['1111', 229],
    ['Fecha de emisión', 300],
    ['16/03/2026', 457],
  ],
  [
    ['N° Cuotapartista', 41],
    ['2222', 233],
  ],
];
export const COLUMN_HEADER: readonly StatementCell[] = [
  ['Especie', 23],
  ['Descripción', 90],
  ['Cantidad', 304],
  ['Garantía', 376],
  ['Precio', 446],
  ['Valor Actual', 525],
];

export function statementRow(
  ticker: string,
  description: string,
  quantity: string,
  price: string,
  value: string,
  collateral = '0.00',
): readonly StatementCell[] {
  return [
    [ticker, 23],
    [description, 84],
    [quantity, 304],
    [collateral, 376],
    [`u$s ${price}`, 446],
    [`u$s ${value}`, 509],
  ];
}

export const STATEMENT_PAGES: readonly StatementPage[] = [
  [
    ...chrome,
    [['Información de cuenta | Tenencias', 23]],
    ...account,
    [
      ['Total', 23],
      ['USD 1.755', 457],
    ],
    [
      ['Instrumentos', 23],
      ['Monedas', 270],
    ],
    [
      ['Cedears', 23],
      ['USD 310', 236],
      ['Pesos', 270],
      ['$ 300.000,00', 475],
    ],
    [
      ['Fondos', 23],
      ['USD 1.100', 231],
      ['Dólares', 270],
      ['USD 40,00', 475],
    ],
    [
      ['US Dollar (Cable)', 270],
      ['USD 5,00', 482],
    ],
    [['Tipo de cambio para esa fecha: MEP $ 1.000,00 | US Dollar $ 1.100,00', 23]],
    [['Evolución de Cartera', 148]],
    [['** Mes en curso', 23]],
    footer,
  ],
  [
    ...chrome,
    [['Distribución por tipo de activos', 23]],
    [['(La valuación de los activos se realiza al valor del dólar MEP)', 23]],
    [['Cedears', 23]],
    COLUMN_HEADER,
    statementRow('KO', 'CEDEAR EMPRESA INVENTADA UNO', '12,00', '20,00', '240'),
    statementRow('MELI', 'CEDEAR EMPRESA INVENTADA DOS', '7,00', '10,00', '70'),
    [['Fondos', 23]],
    COLUMN_HEADER,
    statementRow('FICT1A', 'Fondo Ficticio Clase A', '2.000,00', '0,55', '1.100'),
    [['La información detallada en este resumen corresponde a activos inventados.', 23]],
    [['Texto legal inventado.', 23]],
    footer,
  ],
  [
    ...chrome,
    [['Información de cuenta', 23]],
    ...account,
    [['Información de titulares y autorizados', 23]],
    [['Persona Inventada Titular', 23]],
    footer,
  ],
];

/** The same words the PDF reader would give, without pdf.js. */
export function statementLines(pages: readonly StatementPage[] = STATEMENT_PAGES) {
  return pages.flatMap((page) =>
    page.map((cells, row) =>
      cells.flatMap(([text, x]) => {
        let offset = 0;
        return text
          .split(' ')
          .filter((word) => word !== '')
          .map((word) => {
            const start = x + offset;
            offset += (word.length + 1) * 3;
            return { text: word, x: start, xEnd: start + word.length * 3, y: 800 - row * 12 };
          });
      }),
    ),
  );
}

/** A real text PDF of the pages, one text run per cell. */
export function statementPdf(pages: readonly StatementPage[] = STATEMENT_PAGES) {
  const escape = (text: string) => text.replace(/[\\()]/g, (char) => `\\${char}`);
  const fontId = 3 + pages.length * 2;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_, at) => `${3 + at * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    ...pages.flatMap((page, at) => {
      const stream = page
        .flatMap((cells, row) =>
          cells.map(
            ([text, x]) => `BT /F1 6 Tf 1 0 0 1 ${x} ${440 - row * 12} Tm (${escape(text)}) Tj ET`,
          ),
        )
        .join('\n');
      return [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 624 454] /Contents ${4 + at * 2} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`,
        `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
      ];
    }),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  // Latin-1: one byte per character, so the offsets above are byte offsets.
  return Uint8Array.from(pdf, (char) => char.charCodeAt(0));
}
