import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/shared/config/env';
import { testEnvSource } from '../helpers/test-env';

const API_ROOT = fileURLToPath(new URL('../..', import.meta.url));
const STARTUP_TIMEOUT_MS = 20_000;
const children: ChildProcess[] = [];

function startServer(overrides: Record<string, string>) {
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    cwd: API_ROOT,
    env: { ...process.env, ...testEnvSource({ LOG_LEVEL: 'info', ...overrides }) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  children.push(child);
  const output = { text: '' };
  const append = (chunk: Buffer) => {
    output.text += chunk.toString();
  };
  child.stdout.on('data', append);
  child.stderr.on('data', append);
  const exited = new Promise<number | null>((resolve) => child.once('exit', resolve));
  return { child, output, exited };
}

afterEach(() => {
  for (const child of children.splice(0)) child.kill('SIGKILL');
});

describe('EMBEDDED_WORKER', () => {
  it('defaults to false and accepts only true or false', () => {
    expect(parseEnv(testEnvSource()).EMBEDDED_WORKER).toBe(false);
    expect(parseEnv(testEnvSource({ EMBEDDED_WORKER: 'true' })).EMBEDDED_WORKER).toBe(true);
    expect(() => parseEnv(testEnvSource({ EMBEDDED_WORKER: 'yes' }))).toThrow(/EMBEDDED_WORKER/);
  });

  it('the API schema never exposes the private key, even with the jobs embedded', () => {
    const env = parseEnv(
      testEnvSource({ EMBEDDED_WORKER: 'true', VAPID_PRIVATE_KEY: 'x'.repeat(43) }),
    );
    expect(env).not.toHaveProperty('VAPID_PRIVATE_KEY');
  });

  it(
    'runs the jobs in the API process and stops both on SIGTERM with exit code 0',
    async () => {
      const { child, output, exited } = startServer({ PORT: '4391', EMBEDDED_WORKER: 'true' });
      await expect
        .poll(() => output.text, { timeout: STARTUP_TIMEOUT_MS })
        .toMatch(/push job started/);
      expect(output.text).toContain('api listening');
      expect(output.text).toContain('email worker started');
      child.kill('SIGTERM');
      expect(await exited).toBe(0);
    },
    STARTUP_TIMEOUT_MS + 12_000,
  );

  it(
    'sad path: a missing jobs setting stops the startup, naming the variable',
    async () => {
      const { output, exited } = startServer({
        PORT: '4392',
        EMBEDDED_WORKER: 'true',
        PUSH_PROVIDER: 'webpush',
        VAPID_PRIVATE_KEY: '',
        VAPID_SUBJECT: '',
      });
      expect(await exited).not.toBe(0);
      expect(output.text).toContain('VAPID_PRIVATE_KEY');
      expect(output.text).not.toContain('api listening');
    },
    STARTUP_TIMEOUT_MS,
  );

  it('the standalone worker and the API stop the jobs before closing the pool', () => {
    for (const file of ['worker.ts', 'server.ts']) {
      const source = readFileSync(new URL(`../../src/${file}`, import.meta.url), 'utf8');
      expect(source.search(/jobs\??\.stop\(\)/), file).toBeGreaterThan(-1);
      expect(source.search(/jobs\??\.stop\(\)/), file).toBeLessThan(source.indexOf('pool.end()'));
    }
  });
});
