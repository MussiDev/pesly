import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** `ci-ok` is the only check GitHub requires, so what it lets through reaches production. */
const repoRoot = fileURLToPath(new URL('../../../../', import.meta.url));
const workflow = readFileSync(join(repoRoot, '.github/workflows/ci.yml'), 'utf8').replaceAll(
  '\r\n',
  '\n',
);
const jobs = workflow.slice(workflow.indexOf('\njobs:\n'));
const gate = jobs.slice(jobs.indexOf('\n  ci-ok:\n'));
const script = gate.slice(gate.indexOf('run: |\n') + 'run: |\n'.length);

// On Windows `bash` may be WSL's, which does not receive the variables; Git always brings its own.
const bash =
  process.platform === 'win32'
    ? join(execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim(), '../../../bin/bash')
    : 'bash';

function exitCode(results: string, code: string): number | null {
  return spawnSync(bash, ['-e', '-c', script], {
    env: { ...process.env, RESULTS: results, CODE: code },
  }).status;
}

describe('the ci-ok job', () => {
  it('always runs and waits for every other job', () => {
    const names = [...jobs.matchAll(/^ {2}([\w-]+):$/gm)].map((match) => match[1]);
    const needs = /^ {4}needs: \[(.+)\]$/m.exec(gate)?.[1]?.split(', ');
    expect(needs).toEqual(names.filter((name) => name !== 'ci-ok'));
    expect(gate).toMatch(/^ {4}if: always\(\)$/m);
  });

  // In the order of `needs`: changes, lint, typecheck, test, coverage, perf, e2e.
  it.each([
    ['everything passes', 'success success success success success success success', 'true'],
    ['only documentation', 'success success success skipped skipped skipped skipped', 'false'],
  ])('passes when: %s', (_name, results, code) => {
    expect(exitCode(results, code)).toBe(0);
  });

  it.each([
    ['one fails', 'success success success success success success failure', 'true'],
    ['a test shard fails', 'success success success failure skipped success success', 'true'],
    ['one is cancelled', 'success success success success success cancelled success', 'true'],
    [
      'lint fails on documentation',
      'success failure success skipped skipped skipped skipped',
      'false',
    ],
    ['changes fails', 'failure success success skipped skipped skipped skipped', ''],
    ['changes is cancelled', 'cancelled success success skipped skipped skipped skipped', ''],
    [
      'a suite is skipped although code changed',
      'success success success success success success skipped',
      'true',
    ],
    [
      'a suite is skipped and changes says nothing',
      'success success success skipped skipped skipped skipped',
      '',
    ],
  ])('fails when: %s', (_name, results, code) => {
    expect(exitCode(results, code)).toBe(1);
  });
});
