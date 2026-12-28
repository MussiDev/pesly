import type { PdfLine } from './pdf-lines';

/**
 * Everything the recognition engine loads comes from the app's own origin (copied there by
 * `scripts/copy-ocr-assets.mjs`), never from a CDN, so no part of a statement leaves the device.
 */
const PATHS = {
  workerPath: '/ocr/worker.min.js',
  corePath: '/ocr/core',
  langPath: '/ocr/lang',
  // A blob worker would inherit the page's policy, which forbids WebAssembly.
  workerBlobURL: false,
  cacheMethod: 'none',
  gzip: true,
};

export interface OcrEngine {
  /** The lines of one picture, in the picture's own pixels, `y` growing upwards. */
  read(image: HTMLCanvasElement, onProgress: (ratio: number) => void): Promise<PdfLine[]>;
  close(): Promise<void>;
}

export async function createOcrEngine(): Promise<OcrEngine> {
  const { createWorker, PSM } = await import('tesseract.js');
  let report: (ratio: number) => void = () => undefined;
  const worker = await createWorker('spa', 1, {
    ...PATHS,
    logger: (message) => {
      if (message.status === 'recognizing text') report(message.progress);
    },
    // Without a handler the library throws outside any promise; the failed call still rejects.
    errorHandler: () => undefined,
  });
  await worker.setParameters({
    tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
    preserve_interword_spaces: '1',
  });
  return {
    async read(image, onProgress) {
      report = onProgress;
      const { data } = await worker.recognize(image, {}, { blocks: true });
      return (data.blocks ?? []).flatMap((block) =>
        block.paragraphs.flatMap((paragraph) =>
          paragraph.lines.map((line) =>
            line.words.map((word) => ({
              text: word.text,
              x: word.bbox.x0,
              xEnd: word.bbox.x1,
              y: -line.bbox.y0,
            })),
          ),
        ),
      );
    },
    async close() {
      await worker.terminate();
    },
  };
}
