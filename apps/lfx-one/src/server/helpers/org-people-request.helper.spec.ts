// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from 'vitest';

// The real `@lfx-one/shared/utils` barrel pulls Angular-only code that cannot load in this server vitest environment, so spread only the submodules this helper uses.
vi.mock('@lfx-one/shared/utils', async () => ({
  ...(await import('../../../../../packages/shared/src/utils/org-employment.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-maintainers.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-lens-time-range.utils')),
}));

import { ServiceValidationError } from '../errors';
import { parseContributorsMaintainers } from './org-people-request.helper';

// lfx-self-serve#7359 — `?maintainers=` on the Contributors route.
describe('parseContributorsMaintainers', () => {
  it('reads a missing value as all contributors', () => {
    expect(parseContributorsMaintainers(undefined, 'op')).toBe('all');
    expect(parseContributorsMaintainers('', 'op')).toBe('all');
  });

  it.each(['only', 'all'] as const)('reads %s', (value) => {
    expect(parseContributorsMaintainers(value, 'op')).toBe(value);
  });

  it.each(['Only', 'true', 'maintainers', 'none'])('rejects %s with a validation error', (value) => {
    expect(() => parseContributorsMaintainers(value, 'op')).toThrow(ServiceValidationError);
  });
});
