// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The pasted-list name lookup and the bulk member create are refused while impersonating (#7154).

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = readFileSync(resolve(__dirname, 'committees.route.ts'), 'utf8');

describe('committee member routes', () => {
  it.each([
    ['/:id/members/name-lookup', 'blockDuringImpersonation, committeeMemberNameLookupRateLimiter'],
    ['/:id/members/bulk', 'blockDuringImpersonation'],
  ])('guards %s', (path, middleware) => {
    expect(source).toContain(`router.post('${path}', ${middleware}, (req, res, next)`);
  });
});
