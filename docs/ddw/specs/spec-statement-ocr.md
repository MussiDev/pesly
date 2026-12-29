# Statement import: Mercado Pago and image-only PDFs

## Why new runtime dependencies

Banco Macro generates its statement PDF as page pictures with no text layer, so the importer has to
recognise the text. The recognition must run on the device: no part of a statement may leave it.

| Dependency | Version | License | Role |
|---|---|---|---|
| `tesseract.js` | 7.0.0 | Apache-2.0 | Worker and browser API |
| `tesseract.js-core` | 7.0.0 | Apache-2.0 | Engine compiled to WebAssembly |
| `@tesseract.js-data/spa` | 1.0.0 | MIT (package); Tesseract language data is Apache-2.0 | Spanish model |

## Delivery

- `apps/web/scripts/copy-ocr-assets.mjs` copies the worker, core and language data to
  `public/ocr` on `dev` and `build`. Nothing is loaded from a CDN.
- Loaded only when a PDF has no text layer, and excluded from the service worker precache.
- The page's Content-Security-Policy is unchanged. `/ocr/*` responses carry their own policy:
  `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'`.

## Safety of what is read

A statement read from an image always goes through an editable review. It cannot be confirmed while
a field is empty, or while previous balance plus all lines (payments included) differs from the
statement balance. Lines that were not understood are listed and must be acknowledged.

## Known limits

- The model can read a slashed zero as an 8 in dates and card numbers; those fields are left empty
  when the result is not valid, and every field stays editable.
- Mercado Pago prints no year: it is taken from the file name or assumed to be the latest past
  closing, and can be changed in the preview.
