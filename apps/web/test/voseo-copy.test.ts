// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { CATALOGS } from './support/render-app';

const { es } = CATALOGS;

function strings(node: unknown, path = ''): [string, string][] {
  if (typeof node === 'string') return [[path, node]];
  return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
    strings(value, path === '' ? key : `${path}.${key}`),
  );
}

describe('Spanish copy speaks in voseo (B3)', () => {
  it('has no tú form', () => {
    const tu =
      /(?<!\p{L})(tú|contigo|puedes|tienes|quieres|debes|eres|apareces|Ábrelo)(?!\p{L})|(^|[.:] )(Elimina|Cambia|Revisa|Elige|Intenta|Ingresa|Selecciona|Pide|Confirma) /iu;
    expect(strings(es).filter(([, text]) => tu.test(text))).toEqual([]);
  });
});
