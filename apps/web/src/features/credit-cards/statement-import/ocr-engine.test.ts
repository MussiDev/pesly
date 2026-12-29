import { describe, expect, it, vi } from 'vitest';
import { createOcrEngine } from './ocr-engine';

const { createWorker, recognize, setParameters, terminate } = vi.hoisted(() => ({
  createWorker: vi.fn(),
  recognize: vi.fn(),
  setParameters: vi.fn(),
  terminate: vi.fn(),
}));

vi.mock('tesseract.js', () => ({ createWorker, PSM: { SINGLE_BLOCK: '6' } }));

describe('recognition engine', () => {
  it('loads everything from the app origin and returns positioned lines', async () => {
    createWorker.mockResolvedValue({ recognize, setParameters, terminate });
    recognize.mockResolvedValue({
      data: {
        blocks: [
          {
            paragraphs: [
              { lines: [{ bbox: { y0: 40 }, words: [{ text: 'SALDO', bbox: { x0: 1, x1: 9 } }] }] },
            ],
          },
        ],
      },
    });

    const engine = await createOcrEngine();
    const lines = await engine.read({} as HTMLCanvasElement, () => undefined);
    await engine.close();

    const options = createWorker.mock.calls[0]?.[2] as Record<string, unknown>;
    for (const path of [options.workerPath, options.corePath, options.langPath]) {
      expect(path).toMatch(/^\/ocr\//);
    }
    expect(options.workerBlobURL).toBe(false);
    expect(lines).toEqual([[{ text: 'SALDO', x: 1, xEnd: 9, y: -40 }]]);
    expect(terminate).toHaveBeenCalled();
  });
});
