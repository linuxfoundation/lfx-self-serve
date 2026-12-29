// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/logger.service', () => ({ logger: { debug: vi.fn(), warning: vi.fn() } }));
// The real stage rule, without the utils barrel, which pulls in Angular.
vi.mock('@lfx-one/shared/utils', () => vi.importActual('../../../../../packages/shared/src/utils/project.utils'));

import { logger } from '../services/logger.service';
import { markViewerFormationManagers } from './formation-team-groups.helper';

describe('markViewerFormationManagers (#7894)', () => {
  const req = {} as never;
  const checkSingleAccess = vi.fn();
  const getProjectsByIds = vi.fn();
  const accessCheck = { checkSingleAccess } as never;
  const projects = { getProjectsByIds } as never;
  const row = (uid: string, projectUid: string) => ({ uid, project_uid: projectUid, my_role: 'Member' }) as never;
  const rows = [row('one', 'forming'), row('two', 'forming'), row('three', 'live'), row('four', 'missing')];
  const flags = (result: { viewer_is_formation_manager?: boolean }[]) => result.map((group) => group.viewer_is_formation_manager ?? false);
  const mark = () => markViewerFormationManagers(req, accessCheck, projects, rows);

  beforeEach(() => {
    vi.clearAllMocks();
    checkSingleAccess.mockResolvedValue(true);
    getProjectsByIds.mockResolvedValue(
      new Map([
        ['forming', { uid: 'forming', stage: 'Formation - Engaged' }],
        ['live', { uid: 'live', stage: 'Active' }],
      ])
    );
  });

  it('flags a formation team member on the groups of projects in formation only', async () => {
    const result = await mark();

    expect(flags(result)).toEqual([true, true, false, false]);
    expect(result[0]).toMatchObject({ uid: 'one', my_role: 'Member' });
    expect(checkSingleAccess).toHaveBeenCalledTimes(1);
    expect(checkSingleAccess).toHaveBeenCalledWith(req, { resource: 'team', id: 'formation', access: 'member' });
    expect(getProjectsByIds).toHaveBeenCalledTimes(1);
  });

  it('leaves the rows alone for a caller outside the formation team, without reading projects', async () => {
    checkSingleAccess.mockResolvedValue(false);

    await expect(mark()).resolves.toBe(rows);
    expect(getProjectsByIds).not.toHaveBeenCalled();
  });

  it('makes no check for an empty list', async () => {
    await expect(markViewerFormationManagers(req, accessCheck, projects, [])).resolves.toEqual([]);
    expect(checkSingleAccess).not.toHaveBeenCalled();
  });

  it.each([
    ['the team check', checkSingleAccess],
    ['the project read', getProjectsByIds],
  ])('returns the rows unchanged when %s fails', async (_name, failing) => {
    failing.mockRejectedValue(new Error('unavailable'));

    await expect(mark()).resolves.toBe(rows);
    expect(logger.warning).toHaveBeenCalled();
  });
});
