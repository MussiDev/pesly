import { itemRows, type FixtureItem } from './santander-visa-fixture';

const header = (...extra: FixtureItem[]): FixtureItem[] => [
  ['Fecha', 40, 61],
  ['Descripción', 82, 124],
  ...extra,
  ['Pesos', 452, 473],
  ['Dólares', 528, 555],
];
const PURCHASE_HEADER = header(['Cuota', 294, 315], ['Operación', 346, 382]);
const subtotal = (pesos: string, dollars = 'US$ 0,00'): FixtureItem[] => [
  ['Subtotal', 40, 70],
  [pesos, 429, 473],
  [dollars, 521, 555],
];

/** A synthetic Mercado Pago card statement with the layout of the real one and invented data. */
export const MERCADO_PAGO_ROWS: (readonly FixtureItem[])[] = [
  [['Este es tu resumen de marzo', 32, 208]],
  [
    ['Total a pagar', 48, 106],
    ['Fecha de cierre', 319, 387],
  ],
  [['27 de marzo', 319, 424]],
  [
    ['Consumos', 66, 113],
    ['$ 12.000,00', 375, 429],
    ['US$ 5,00', 505, 547],
  ],
  [['DETALLE DE MOVIMIENTOS', 32, 145]],
  [['Composición del saldo del periodo anterior', 50, 280]],
  header(),
  [
    ['27/feb', 40, 61],
    ['Total a pagar del periodo anterior', 82, 200],
    ['$ 1.000,00', 440, 473],
  ],
  [
    ['02/mar', 40, 61],
    ['Pago de tarjeta', 82, 200],
    ['-$ 1.000,00', 440, 473],
  ],
  subtotal('$ 0,00'),
  [['Consumos', 50, 107]],
  [['Con tarjeta virtual', 32, 111]],
  PURCHASE_HEADER,
  [
    ['05/mar', 40, 63],
    ['MERPAGO*TIENDAINVENTADA', 82, 181],
    ['2 de 6', 294, 315],
    ['100001', 351, 377],
    ['$ 10.000,00', 430, 473],
  ],
  [
    ['12/mar', 40, 63],
    ['ALMACEN FICTICIO', 82, 181],
    ['100002', 351, 377],
    ['$ 2.000,00', 430, 473],
  ],
  [
    ['20/mar', 40, 63],
    ['SERVICIO DEL EXTERIOR', 82, 181],
    ['100003', 351, 377],
    ['US$ 5,00', 521, 555],
  ],
  subtotal('$ 12.000,00', 'US$ 5,00'),
  [['1', 167, 170]],
  [['Impuestos e intereses', 50, 167]],
  header(),
  [
    ['27/mar', 40, 64],
    ['Impuesto de sellos', 82, 174],
    ['$ 12,50', 446, 473],
  ],
  subtotal('$ 12,50'),
  [['Pagos anticipados', 50, 148]],
  [['No realizaste pagos anticipados', 242, 353]],
  [['Ajustes y devoluciones', 50, 173]],
  header(),
  [
    ['22/mar', 40, 64],
    ['Devolucion ALMACEN FICTICIO', 82, 174],
    ['-$ 500,00', 446, 473],
  ],
  subtotal('-$ 500,00'),
  [
    ['Total a pagar', 40, 87],
    ['$ 11.512,50', 429, 473],
    ['US$ 5,00', 521, 555],
  ],
  [['INFORMACIÓN ADICIONAL', 32, 141]],
  [
    ['Cierre actual', 56, 101],
    ['27 de marzo', 180, 240],
    ['Vencimiento actual', 300, 368],
    ['2 de abril', 440, 493],
  ],
  [['Fue emitido por MercadoLibre S.R.L.', 32, 533]],
];

export const mercadoPagoLines = (rows = MERCADO_PAGO_ROWS) => itemRows(rows);
