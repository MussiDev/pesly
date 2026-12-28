import { extractPdfLines } from '../../credit-cards/statement-import/extract-pdf-lines';
import type { PdfLine } from '../../credit-cards/statement-import/pdf-lines';
import { StatementParseError } from '../../credit-cards/statement-import/statement-types';
import { BalanzParseError } from './balanz-types';
import { parseBalanzStatement, type BalanzStatement } from './parse-balanz-statement';

export const BALANZ_PDF_MAX_BYTES = 5 * 1024 * 1024;

/**
 * Reads a Balanz "Resumen de cuenta" PDF in the browser from its text layer (no OCR): the file
 * never leaves the device and nothing is stored. `pdfjs` can be injected by the tests.
 */
export async function parseBalanzPdf(
  file: File,
  pdfjs?: Parameters<typeof extractPdfLines>[1],
): Promise<BalanzStatement> {
  if (file.size > BALANZ_PDF_MAX_BYTES) throw new BalanzParseError('pdfTooLarge');
  let lines: PdfLine[];
  try {
    lines = await extractPdfLines(await file.arrayBuffer(), pdfjs);
  } catch (error) {
    const locked = error instanceof StatementParseError && error.code === 'passwordRequired';
    throw new BalanzParseError(locked ? 'pdfProtected' : 'pdfUnreadable');
  }
  return parseBalanzStatement(lines);
}
