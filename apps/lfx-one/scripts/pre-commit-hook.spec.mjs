// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

// Exercise the actual hook in isolation; never format, lint, or stage the real worktree.
const hook = readFileSync(new URL('../../../.husky/pre-commit', import.meta.url), 'utf8');

function runHook({ output = '[COMPLETED] Applying modifications from tasks...', lintStagedExit = 0, failedCheck = '' } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'lfx-pre-commit-'));
  try {
    for (const name of ['check-headers.sh', 'check-fixture-emails.sh', 'check-company-email-guards.sh']) {
      writeFileSync(join(cwd, name), `#!/bin/sh\necho '${name}' >> commands\n[ "$FAILED_CHECK" != '${name}' ]\n`, { mode: 0o755 });
    }
    writeFileSync(
      join(cwd, 'yarn'),
      `#!/bin/sh
printf '%s\n' "$*" >> commands
if [ "$*" = 'exec lint-staged' ]; then
  [ "$FORCE_COLOR" = 0 ] && [ "$TERM" = dumb ] || exit 99
  printf '%s\n' "$LINT_STAGED_OUTPUT" >&2
  exit "$LINT_STAGED_EXIT"
fi
[ "$FAILED_CHECK" != "$1" ]
`,
      { mode: 0o755 }
    );
    const result = spawnSync('sh', ['-c', hook], {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${cwd}:${process.env.PATH}`,
        LINT_STAGED_OUTPUT: output,
        LINT_STAGED_EXIT: String(lintStagedExit),
        FAILED_CHECK: failedCheck,
      },
    });
    return { ...result, commands: readFileSync(join(cwd, 'commands'), 'utf8').trim().split('\n') };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

describe('pre-commit fail-closed checks', () => {
  it('runs every check when lint-staged succeeds and preserves task output', () => {
    const result = runHook();
    expect(result.status, result.stderr).toBe(0);
    expect(result.commands).toEqual([
      'check-headers.sh',
      'check-fixture-emails.sh',
      'check-company-email-guards.sh',
      'exec lint-staged',
      'format:check',
      'lint:check',
      'check-types',
    ]);
    expect(result.stdout).toContain('[COMPLETED] Applying modifications from tasks...');
  });

  it('rejects a reported staging failure even when lint-staged exits 0', () => {
    const result = runHook({ output: '[FAILED] The following paths are ignored by one of your .gitignore files:' });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('[FAILED]');
    expect(result.stderr).toContain('lint-staged reported a failed task');
    expect(result.commands.at(-1)).toBe('exec lint-staged');
  });

  it('rejects a nonzero lint-staged exit even without a task failure marker', () => {
    const result = runHook({ lintStagedExit: 2, output: 'Unable to load lint-staged configuration' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Unable to load lint-staged configuration');
    expect(result.commands.at(-1)).toBe('exec lint-staged');
  });

  it.each([
    ['check-headers.sh', 'License header check failed. Please add missing headers.'],
    ['check-fixture-emails.sh', 'Fixture data check failed. Replace real organization names, account ids, domains and emails with synthetic test data.'],
    ['check-company-email-guards.sh', 'Company-address guard check failed. See the output above.'],
    ['format:check', ''],
    ['lint:check', ''],
    ['check-types', ''],
  ])('stops after %s fails and preserves guard guidance even without Husky passing sh -e', (failedCheck, guidance) => {
    const result = runHook({ failedCheck });
    expect(result.status).not.toBe(0);
    expect(result.commands.at(-1)).toBe(failedCheck);
    if (guidance) {
      expect(result.stdout).toContain(guidance);
    }
    if (failedCheck === 'check-headers.sh') {
      expect(result.stdout).toContain('Run ./check-headers.sh to see which files are missing headers.');
    }
  });
});
