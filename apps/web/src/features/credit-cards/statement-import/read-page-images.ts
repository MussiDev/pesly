import { loadPdfJs, statementErrorOf } from './extract-pdf-lines';
import { bandEnds, imageBox, multiply, type Box, type Matrix } from './image-geometry';
import { createOcrEngine, type OcrEngine } from './ocr-engine';
import type { PdfLine } from './pdf-lines';
import { StatementParseError, type StatementParseOptions } from './statement-types';

type PdfJs = Awaited<ReturnType<typeof loadPdfJs>>;
type PdfPage = Awaited<ReturnType<Awaited<ReturnType<PdfJs['getDocument']>['promise']>['getPage']>>;

const MAX_PAGES = 8;
/** The width a strip is enlarged to before recognition; small statement fonts need it. */
const OCR_WIDTH = 3660;
/** Canvas area that mobile browsers still allocate. */
const MAX_CANVAS_PIXELS = 14_000_000;
const CREATE_TIMEOUT_MS = 90_000;

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const element = document.createElement('canvas');
  element.width = Math.ceil(width);
  element.height = Math.ceil(height);
  const context = element.getContext('2d', { willReadFrequently: true });
  if (context === null) throw new StatementParseError('ocrFailed');
  return [element, context];
}

/** The pictures a page draws, in page units. */
async function pictureBoxes(lib: PdfJs, page: PdfPage): Promise<Box[]> {
  const operators = await page.getOperatorList();
  const boxes: Box[] = [];
  const saved: Matrix[] = [];
  let matrix: Matrix = [1, 0, 0, 1, 0, 0];
  operators.fnArray.forEach((operator, index) => {
    // pdf.js types the arguments as `any[]`: a matrix for `transform`, `[id, width, height]` here.
    const args = operators.argsArray[index] as unknown[];
    if (operator === lib.OPS.save) saved.push(matrix);
    else if (operator === lib.OPS.restore) matrix = saved.pop() ?? matrix;
    else if (operator === lib.OPS.transform) matrix = multiply(matrix, args as Matrix);
    else if (operator === lib.OPS.paintImageXObject) {
      boxes.push(imageBox(matrix, Number(args[1])));
    }
  });
  return boxes;
}

/**
 * One page as a picture cropped to what its images cover, at their own resolution. Without the
 * page margins, a line cut between two pages fits together again when the pages are stacked.
 */
async function pageStrip(lib: PdfJs, page: PdfPage): Promise<HTMLCanvasElement> {
  const boxes = await pictureBoxes(lib, page);
  const own = Math.max(0, ...boxes.map((box) => box.pixels / (box.x1 - box.x0)));
  const scale = Math.min(4, Math.max(1, own || 2.5));
  const viewport = page.getViewport({ scale });
  const [full] = canvas(viewport.width, viewport.height);
  await page.render({ canvas: full, viewport }).promise;
  if (boxes.length === 0) return full;
  // pdf.js types the converted points as `any[]`.
  const [ax, ay] = viewport.convertToViewportPoint(
    Math.min(...boxes.map((box) => box.x0)),
    Math.min(...boxes.map((box) => box.y0)),
  ) as [number, number];
  const [bx, by] = viewport.convertToViewportPoint(
    Math.max(...boxes.map((box) => box.x1)),
    Math.max(...boxes.map((box) => box.y1)),
  ) as [number, number];
  const left = Math.round(Math.min(ax, bx));
  const top = Math.round(Math.min(ay, by));
  const width = Math.round(Math.abs(bx - ax));
  const height = Math.round(Math.abs(by - ay));
  const [cropped, context] = canvas(width, height);
  context.drawImage(full, left, top, width, height, 0, 0, width, height);
  return cropped;
}

function stack(strips: readonly HTMLCanvasElement[]): HTMLCanvasElement {
  const width = Math.max(...strips.map((strip) => strip.width));
  const height = strips.reduce((sum, strip) => sum + strip.height, 0);
  const [whole, context] = canvas(width, height);
  context.fillStyle = 'white';
  context.fillRect(0, 0, whole.width, whole.height);
  let top = 0;
  for (const strip of strips) {
    context.drawImage(strip, 0, top);
    top += strip.height;
  }
  return whole;
}

function blankRows(image: HTMLCanvasElement): boolean[] {
  const context = image.getContext('2d');
  if (context === null) throw new StatementParseError('ocrFailed');
  const { data } = context.getImageData(0, 0, image.width, image.height);
  return Array.from({ length: image.height }, (_, row) => {
    for (let x = 0; x < image.width; x += 1) {
      if ((data[(row * image.width + x) * 4 + 1] ?? 255) < 200) return false;
    }
    return true;
  });
}

/** Enlarged smoothly, in grey and with more contrast: what recognition reads best. */
function enlarge(
  source: HTMLCanvasElement,
  top: number,
  height: number,
  factor: number,
): HTMLCanvasElement {
  const [big, context] = canvas(source.width * factor, height * factor);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.fillStyle = 'white';
  context.fillRect(0, 0, big.width, big.height);
  context.drawImage(source, 0, top, source.width, height, 0, 0, big.width, big.height);
  const pixels = context.getImageData(0, 0, big.width, big.height);
  const { data } = pixels;
  for (let i = 0; i < data.length; i += 4) {
    const grey = ((data[i] ?? 0) * 3 + (data[i + 1] ?? 0) * 6 + (data[i + 2] ?? 0)) / 10;
    const value = ((grey - 80) * 255) / 160;
    data[i] = data[i + 1] = data[i + 2] = value;
  }
  context.putImageData(pixels, 0, 0);
  return big;
}

/** Rejects as soon as the person cancels, whatever the awaited work is doing. */
function abortable<T>(work: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (signal === undefined) return work;
  return new Promise((resolve, reject) => {
    const cancel = () => {
      reject(new StatementParseError('cancelled'));
    };
    if (signal.aborted) cancel();
    else signal.addEventListener('abort', cancel, { once: true });
    work.then(resolve, reject).finally(() => {
      signal.removeEventListener('abort', cancel);
    });
  });
}

async function engine(signal: AbortSignal | undefined): Promise<OcrEngine> {
  const creating = createOcrEngine();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // A worker script that fails to load never settles the library's promise.
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new StatementParseError('ocrFailed'));
    }, CREATE_TIMEOUT_MS);
  });
  try {
    return await abortable(Promise.race([creating, timeout]), signal);
  } catch (error) {
    void creating.then((late) => late.close()).catch(() => undefined);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export interface ImageReading {
  lines: PdfLine[];
  /** What was read, to compare against; a data URL that only lives in memory. */
  image: string;
}

/** Reads a PDF without a text layer by recognising its pages on the device. */
export async function readPageImages(
  data: ArrayBuffer,
  { password, onProgress, signal }: StatementParseOptions = {},
): Promise<ImageReading> {
  let whole: HTMLCanvasElement;
  try {
    const lib = await loadPdfJs();
    const task = lib.getDocument({
      data: new Uint8Array(data).slice(),
      ...(password === undefined ? {} : { password }),
    });
    const document = await abortable(task.promise, signal);
    if (document.numPages > MAX_PAGES) throw new StatementParseError('tooLarge');
    const strips: HTMLCanvasElement[] = [];
    for (let number = 1; number <= document.numPages; number += 1) {
      const page = await document.getPage(number);
      strips.push(await abortable(pageStrip(lib, page), signal));
    }
    await task.destroy();
    whole = stack(strips);
  } catch (error) {
    throw error instanceof StatementParseError ? error : statementErrorOf(error);
  }

  onProgress?.(0);
  let ocr: OcrEngine | undefined;
  try {
    ocr = await engine(signal);
    const factor = Math.min(4, Math.max(1, OCR_WIDTH / whole.width));
    const maxRows = Math.floor(MAX_CANVAS_PIXELS / (whole.width * factor * factor));
    const ends = bandEnds(blankRows(whole), maxRows);
    const lines: PdfLine[] = [];
    let top = 0;
    for (const [index, end] of ends.entries()) {
      const band = enlarge(whole, top, end - top, factor);
      const read = await abortable(
        ocr.read(band, (ratio) => onProgress?.((index + ratio) / ends.length)),
        signal,
      );
      const offset = top;
      lines.push(
        ...read.map((line) =>
          line.map((word) => ({
            ...word,
            x: word.x / factor,
            xEnd: word.xEnd / factor,
            y: word.y / factor - offset,
          })),
        ),
      );
      top = end;
    }
    return { lines, image: whole.toDataURL('image/png') };
  } catch (error) {
    throw error instanceof StatementParseError ? error : new StatementParseError('ocrFailed');
  } finally {
    void ocr?.close();
  }
}
