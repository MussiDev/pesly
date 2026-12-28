import { monospacedLines } from './macro-visa-fixture';
import type { PdfLine } from './pdf-lines';

/**
 * Right edges (in characters) of the `$` and `u$s` amounts. The previous balance and the payments
 * sit to the left of the consumption rows, as the real layout draws them.
 */
const PESOS_END = 80;
const DOLLARS_END = 100;
const BALANCE_PESOS_END = 66;
const BALANCE_DOLLARS_END = 83;

function columns(pesosEnd: number, dollarsEnd: number) {
  return (left: string, pesos = '', dollars = ''): string => {
    const first = left.padEnd(pesosEnd - pesos.length) + pesos;
    return dollars === '' ? first : first.padEnd(dollarsEnd - dollars.length) + dollars;
  };
}

const row = columns(PESOS_END, DOLLARS_END);
const balanceRow = columns(BALANCE_PESOS_END, BALANCE_DOLLARS_END);

export const RESUMEN_HEADER_ROWS: readonly string[] = [
  'Sucursal: 100 - SUCURSAL INVENTADA',
  'CIERRE 20 Mar 26      VENCIMIENTO 03 Abr 26',
  'Cierre Ant.: 18 Feb 26 Vto. Ant.: 03 Mar 26',
  'LIMITE:     COMPRA   $   100.000,00',
  '   Fecha       Comprobante Referencia                        $            u$s',
];

export const RESUMEN_DETAIL_ROWS: readonly string[] = [
  balanceRow('                 SALDO ANTERIOR', '1.500,00', '0,00'),
  balanceRow(' 02 Marzo      26        SU PAGO EN PESOS', '1.500,00-'),
  row('             11 Enero       26 004321 *  TIENDA INVENTADA        C.03/06', '2500,00'),
  row('             14 Marzo       26 004322 *  SERVICIO DEL EXTERIOR', '', '7,25'),
  row('             TARJETA 1234 Total Consumos de PERSONA DE PRUEBA', '2500,00 *', '7,25 *'),
  row(' 20 Marzo      26             IMPUESTO DE SELLOS        $', '12,50'),
];

export const RESUMEN_FOOTER_ROWS: readonly string[] = [
  'Cuotas a vencer:',
  'Abril/26   Mayo/26',
  '$2.500,00  $2.500,00',
  'TNA 70,00        Saldo Actual            $ 2.512,50             U$S 7,25',
];

export function macroResumenLines(detail: readonly string[] = RESUMEN_DETAIL_ROWS): PdfLine[] {
  return monospacedLines([...RESUMEN_HEADER_ROWS, ...detail, ...RESUMEN_FOOTER_ROWS]);
}
