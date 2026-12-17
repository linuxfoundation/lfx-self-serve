// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

// This layer composes ProjectService/CommitteeService — both mocked wholesale so these tests
// exercise only CreatePickerService's own logic (relation-set selection, direct-grant
// nesting/partitioning, node shaping), not the underlying query-service calls (covered in
// project.service.spec.ts / committee.service.spec.ts).
const { getDirectGrantProjects, getChildProjects, searchCreatableProjects, getProjectsByIds } = vi.hoisted(() => ({
  getDirectGrantProjects: vi.fn(),
  getChildProjects: vi.fn(),
  searchCreatableProjects: vi.fn(),
  getProjectsByIds: vi.fn(),
}));
const { getDirectGrantCommittees, searchCreatableCommittees, getCreatableCommittees } = vi.hoisted(() => ({
  getDirectGrantCommittees: vi.fn(),
  searchCreatableCommittees: vi.fn(),
  getCreatableCommittees: vi.fn(),
}));

vi.mock('@lfx-one/shared/constants', () => ({ COMMITTEE_WRITE_ARTIFACT_TYPES: ['meeting', 'survey', 'vote'] }));
vi.mock('@lfx-one/shared/utils', () => ({ computeIsFoundation: (project: any) => !!project?.isFoundationStub }));
vi.mock('./project.service', () => ({
  ProjectService: class {
    public getDirectGrantProjects = getDirectGrantProjects;
    public getChildProjects = getChildProjects;
    public searchCreatableProjects = searchCreatableProjects;
    public getProjectsByIds = getProjectsByIds;
  },
}));
vi.mock('./committee.service', () => ({
  CommitteeService: class {
    public getDirectGrantCommittees = getDirectGrantCommittees;
    public searchCreatableCommittees = searchCreatableCommittees;
    public getCreatableCommittees = getCreatableCommittees;
  },
}));
vi.mock('./logger.service', () => ({
  logger: { debug: vi.fn(), warning: vi.fn(), startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), info: vi.fn(), sanitize: (v: unknown) => v },
}));

import type { Request } from 'express';

import { CreatePickerService } from './create-picker.service';

const req = {} as unknown as Request;

function project(uid: string, isFoundation = false, parentUid = '') {
  return { uid, name: uid, slug: uid, isFoundationStub: isFoundation, parent_uid: parentUid };
}

function committee(uid: string, projectUid: string, parentUid?: string) {
  return { uid, name: uid, project_uid: projectUid, parent_uid: parentUid, writer: true };
}

describe('CreatePickerService', () => {
  let service: CreatePickerService;

  beforeEach(() => {
    getDirectGrantProjects.mockReset();
    getChildProjects.mockReset();
    searchCreatableProjects.mockReset();
    getProjectsByIds.mockReset();
    getDirectGrantCommittees.mockReset();
    searchCreatableCommittees.mockReset();
    getCreatableCommittees.mockReset();

    // Default: every requested project_uid resolves — individual tests override this to exercise
    // the "project couldn't be resolved" omission path.
    getProjectsByIds.mockImplementation((_req: Request, uids: string[] | Set<string>) => {
      const uidArray = Array.from(uids);
      return Promise.resolve(new Map(uidArray.map((uid) => [uid, { uid, slug: uid, name: uid, isFoundationStub: uid === 'foundation-project' }])));
    });

    service = new CreatePickerService();
  });

  describe('getTree', () => {
    it('nests a direct-grant committee under its project instead of listing it top-level', async () => {
      getDirectGrantProjects.mockResolvedValueOnce([project('proj-1')]);
      getDirectGrantCommittees.mockResolvedValueOnce([committee('committee-1', 'proj-1')]);

      const result = await service.getTree(req, 'meeting');

      expect(result.projects.map((p) => p.uid)).toEqual(['proj-1']);
      expect(result.committees).toEqual([]);
    });

    it('surfaces a direct-grant committee as a top-level orphan when its project has no direct grant', async () => {
      getDirectGrantProjects.mockResolvedValueOnce([project('proj-1')]);
      getDirectGrantCommittees.mockResolvedValueOnce([committee('orphan-committee', 'other-project')]);

      const result = await service.getTree(req, 'meeting');

      expect(result.committees.map((c) => c.uid)).toEqual(['orphan-committee']);
    });

    it('skips committee lookups entirely for artifact types that cannot target a committee', async () => {
      getDirectGrantProjects.mockResolvedValueOnce([project('proj-1')]);

      await service.getTree(req, 'newsletter');

      expect(getDirectGrantCommittees).not.toHaveBeenCalled();
    });

    it('requests the meeting_coordinator relation only for the meeting artifact type', async () => {
      getDirectGrantProjects.mockResolvedValue([]);
      getDirectGrantCommittees.mockResolvedValue([]);

      await service.getTree(req, 'meeting');
      expect(getDirectGrantProjects).toHaveBeenLastCalledWith(req, true);

      await service.getTree(req, 'vote');
      expect(getDirectGrantProjects).toHaveBeenLastCalledWith(req, false);
    });

    it('omits a committee whose project cannot be resolved, rather than emitting blank project fields', async () => {
      getDirectGrantProjects.mockResolvedValueOnce([]);
      getDirectGrantCommittees.mockResolvedValueOnce([committee('orphan-unresolvable', 'missing-project')]);
      getProjectsByIds.mockResolvedValueOnce(new Map());

      const result = await service.getTree(req, 'meeting');

      expect(result.committees).toEqual([]);
    });

    // An outage must not drop the committee and leave an empty tree, which the picker can read as "no access".
    it('resolves committee projects strictly and rejects when that lookup fails', async () => {
      getDirectGrantProjects.mockResolvedValueOnce([]);
      getDirectGrantCommittees.mockResolvedValueOnce([committee('orphan-committee', 'other-project')]);
      getProjectsByIds.mockRejectedValueOnce(new Error('project lookup unavailable'));

      await expect(service.getTree(req, 'vote')).rejects.toThrow('project lookup unavailable');
      expect(getProjectsByIds).toHaveBeenCalledWith(req, ['other-project'], undefined, { strict: true });
    });

    it('excludes a direct-grant child project from the root when its parent project is also directly granted', async () => {
      getDirectGrantProjects.mockResolvedValueOnce([project('parent-proj'), project('child-proj', false, 'parent-proj')]);
      getDirectGrantCommittees.mockResolvedValueOnce([]);

      const result = await service.getTree(req, 'meeting');

      expect(result.projects.map((p) => p.uid)).toEqual(['parent-proj']);
    });

    it('excludes a direct-grant sub-committee from the root when its parent committee is also directly granted', async () => {
      getDirectGrantProjects.mockResolvedValueOnce([]);
      getDirectGrantCommittees.mockResolvedValueOnce([
        committee('parent-committee', 'unrelated-project'),
        committee('sub-committee', 'unrelated-project', 'parent-committee'),
      ]);

      const result = await service.getTree(req, 'meeting');

      expect(result.committees.map((c) => c.uid)).toEqual(['parent-committee']);
    });
  });

  describe('getChildren', () => {
    it('fans out a project node into child projects and its committees', async () => {
      getChildProjects.mockResolvedValueOnce([project('child-project')]);
      getCreatableCommittees.mockResolvedValueOnce([committee('project-committee', 'parent-uid')]);

      const result = await service.getChildren(req, 'project', 'parent-uid', 'meeting');

      expect(result.projects.map((p) => p.uid)).toEqual(['child-project']);
      expect(result.committees.map((c) => c.uid)).toEqual(['project-committee']);
      expect(getCreatableCommittees).toHaveBeenCalledWith(req, { tags: 'project_uid:parent-uid' });
      expect(getProjectsByIds).toHaveBeenCalledWith(req, ['parent-uid'], undefined, { strict: true });
    });

    it('fans out a committee node into child committees only', async () => {
      getCreatableCommittees.mockResolvedValueOnce([committee('sub-committee', 'some-project')]);

      const result = await service.getChildren(req, 'committee', 'parent-committee-uid', 'meeting');

      expect(result.projects).toEqual([]);
      expect(result.committees.map((c) => c.uid)).toEqual(['sub-committee']);
      expect(getCreatableCommittees).toHaveBeenCalledWith(req, { parent: 'committee:parent-committee-uid' });
      expect(getProjectsByIds).toHaveBeenCalledWith(req, ['some-project'], undefined, { strict: true });
      expect(getChildProjects).not.toHaveBeenCalled();
    });

    // An empty answer hides the row's chevron, so a failure must reach the client as one, which keeps the chevron to retry.
    it.each([
      ['child projects', () => getChildProjects.mockRejectedValueOnce(new Error('load failed'))],
      ['committees', () => getCreatableCommittees.mockRejectedValueOnce(new Error('load failed'))],
    ])('rejects when loading the %s fails, instead of answering no children', async (_what, fail) => {
      getChildProjects.mockResolvedValue([]);
      getCreatableCommittees.mockResolvedValue([]);
      fail();

      await expect(service.getChildren(req, 'project', 'parent-uid', 'meeting')).rejects.toThrow('load failed');
    });

    it("excludes nested sub-committees from a project node's direct committee children when their parent is reachable there", async () => {
      getChildProjects.mockResolvedValueOnce([]);
      getCreatableCommittees.mockResolvedValueOnce([committee('top-level', 'parent-uid'), committee('nested', 'parent-uid', 'top-level')]);

      const result = await service.getChildren(req, 'project', 'parent-uid', 'meeting');

      expect(result.committees.map((c) => c.uid)).toEqual(['top-level']);
    });

    it('keeps a nested committee under the project directly when its parent committee is not writable/reachable there', async () => {
      getChildProjects.mockResolvedValueOnce([]);
      getCreatableCommittees.mockResolvedValueOnce([committee('nested-orphan', 'parent-uid', 'unreachable-parent')]);

      const result = await service.getChildren(req, 'project', 'parent-uid', 'meeting');

      expect(result.committees.map((c) => c.uid)).toEqual(['nested-orphan']);
    });

    it('returns nothing for a committee parent when the artifact type disallows committee targets', async () => {
      const result = await service.getChildren(req, 'committee', 'parent-uid', 'newsletter');

      expect(result).toEqual({ projects: [], committees: [] });
      expect(getCreatableCommittees).not.toHaveBeenCalled();
    });
  });

  describe('search', () => {
    it('returns only permitted rows across both resource types', async () => {
      searchCreatableProjects.mockResolvedValueOnce([project('found-project')]);
      searchCreatableCommittees.mockResolvedValueOnce([committee('found-committee', 'some-project')]);

      const result = await service.search(req, 'kubernetes', 'meeting');

      expect(result.projects.map((p) => p.uid)).toEqual(['found-project']);
      expect(result.committees.map((c) => c.uid)).toEqual(['found-committee']);
    });
  });
});
