// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

// The `@lfx-one/shared/*` alias isn't wired into vitest without Angular, so collaborators
// that touch shared utilities are mocked. computeIsFoundation is a pure function imported
// by the service — stub it here so the spec stays Angular-free.
const { getPersonas, getProjectsByIds, loggerWarning, loggerDebug } = vi.hoisted(() => ({
  getPersonas: vi.fn(),
  getProjectsByIds: vi.fn(),
  loggerWarning: vi.fn(),
  loggerDebug: vi.fn(),
}));

vi.mock('./persona-detection.service', () => ({
  PersonaDetectionService: class {
    public getPersonas = getPersonas;
  },
}));
vi.mock('./project.service', () => ({
  ProjectService: class {
    public getProjectsByIds = getProjectsByIds;
  },
}));
vi.mock('./logger.service', () => ({
  logger: {
    startOperation: vi.fn(() => 0),
    success: vi.fn(),
    error: vi.fn(),
    warning: loggerWarning,
    debug: loggerDebug,
    info: vi.fn(),
  },
}));
vi.mock('@lfx-one/shared/utils', () => ({
  computeIsFoundation: vi.fn((p) => p.is_foundation === true),
}));
vi.mock('@lfx-one/shared/interfaces', () => ({}));

import type { Request } from 'express';

import { PersonaDetectionService } from './persona-detection.service';
import { PersonaEnrichmentService } from './persona-enrichment.service';

const req = {} as unknown as Request;

const makePersonaProject = (overrides: Partial<Record<string, unknown>> = {}) => ({
  projectUid: 'uid-a',
  projectSlug: 'slug-a',
  projectName: null,
  parentProjectUid: null,
  isFoundation: false,
  logoUrl: null,
  description: null,
  detections: [],
  personas: ['contributor'],
  ...overrides,
});

describe('PersonaEnrichmentService.getEnrichedPersonas', () => {
  let service: PersonaEnrichmentService;

  beforeEach(() => {
    getPersonas.mockReset();
    getProjectsByIds.mockReset();
    loggerWarning.mockReset();
    loggerDebug.mockReset();
    service = new PersonaEnrichmentService(new PersonaDetectionService());
  });

  it('returns base response unchanged when projects list is empty', async () => {
    const base = { projects: [], personaProjects: {}, error: null };
    getPersonas.mockResolvedValueOnce(base);

    const result = await service.getEnrichedPersonas(req);

    expect(result).toBe(base);
    expect(getProjectsByIds).not.toHaveBeenCalled();
  });

  it('returns base response unchanged when upstream signals an error', async () => {
    const base = { projects: [makePersonaProject()], personaProjects: {}, error: 'upstream_error' };
    getPersonas.mockResolvedValueOnce(base);

    const result = await service.getEnrichedPersonas(req);

    expect(result).toBe(base);
    expect(getProjectsByIds).not.toHaveBeenCalled();
  });

  it('merges project metadata when the batch returns a matching uid', async () => {
    const project = makePersonaProject({ projectUid: 'uid-a', projectSlug: 'slug-a' });
    getPersonas.mockResolvedValueOnce({ projects: [project], personaProjects: {}, error: null });
    const backendProject = { uid: 'uid-a', name: 'Project A', logo_url: 'https://logo', parent_uid: 'uid-parent', description: 'Desc', is_foundation: false };
    getProjectsByIds.mockResolvedValueOnce(new Map([['uid-a', backendProject]]));

    const result = await service.getEnrichedPersonas(req);

    expect(result.projects[0]).toMatchObject({
      projectName: 'Project A',
      logoUrl: 'https://logo',
      parentProjectUid: 'uid-parent',
      description: 'Desc',
    });
    expect(loggerWarning).not.toHaveBeenCalled();
  });

  const record = (uid: string, slug: string) => ({
    uid,
    slug,
    name: `Project ${uid}`,
    logo_url: null,
    parent_uid: null,
    description: null,
    is_foundation: false,
  });

  // `slug-b` is the reply before persona-service#49, '' the reply after it.
  it.each(['slug-b', ''])('drops a project the batch does not return (slug %j) from projects and personaProjects', async (unreadableSlug) => {
    const readable = makePersonaProject({ personas: ['board-member'] });
    const unreadable = makePersonaProject({ projectUid: 'uid-b', projectSlug: unreadableSlug, personas: ['contributor'] });
    const base = {
      projects: [readable, unreadable],
      personaProjects: {},
      personas: ['board-member', 'contributor'],
      organizations: [{ accountId: 'org-1' }],
      error: null,
    };
    getPersonas.mockResolvedValueOnce(base);
    getProjectsByIds.mockResolvedValueOnce(new Map([['uid-a', record('uid-a', 'slug-a')]]));

    const result = await service.getEnrichedPersonas(req);

    expect(result.projects.map((p) => p.projectUid)).toEqual(['uid-a']);
    expect(result.personaProjects).toEqual({ 'board-member': [{ projectUid: 'uid-a', projectSlug: 'slug-a', projectName: 'Project uid-a' }] });
    // Role detection is untouched, and so is the cached detection object.
    expect(result.personas).toEqual(['board-member', 'contributor']);
    expect(result.organizations).toBe(base.organizations);
    expect(base.projects).toHaveLength(2);
    expect(loggerWarning).not.toHaveBeenCalled();
  });

  it('logs the dropped count at debug, without slugs or uids', async () => {
    getPersonas.mockResolvedValueOnce({ projects: [makePersonaProject(), makePersonaProject({ projectUid: 'uid-b' })], personaProjects: {}, error: null });
    getProjectsByIds.mockResolvedValueOnce(new Map());

    const result = await service.getEnrichedPersonas(req);

    expect(result.projects).toEqual([]);
    expect(result.personaProjects).toEqual({});
    expect(loggerDebug).toHaveBeenCalledWith(req, 'get_enriched_personas', expect.any(String), { dropped_count: 2, lookup_failed: false });
  });

  it('keeps slugged rows of a failed batch only, and drops its blank-slug rows', async () => {
    const slugged = makePersonaProject({ projectUid: 'uid-slugged', projectSlug: 'slug-slugged' });
    const blank = makePersonaProject({ projectUid: 'uid-blank', projectSlug: '' });
    // Answered by another batch, which did not return it: still unreadable.
    const denied = makePersonaProject({ projectUid: 'uid-denied', projectSlug: 'slug-denied' });
    getPersonas.mockResolvedValueOnce({ projects: [slugged, blank, denied], personaProjects: {}, error: null });
    getProjectsByIds.mockImplementationOnce(async (_req, _uids, _options, lookup) => {
      lookup.onBatchFailure(['uid-slugged', 'uid-blank']);
      return new Map();
    });

    const result = await service.getEnrichedPersonas(req);

    expect(result.projects).toEqual([slugged]);
    expect(result.projects[0].tierResolved).toBeUndefined();
  });

  it('fills a blank slug from the record of a project the caller can read', async () => {
    getPersonas.mockResolvedValueOnce({ projects: [makePersonaProject({ projectSlug: '' })], personaProjects: {}, error: null });
    getProjectsByIds.mockResolvedValueOnce(new Map([['uid-a', record('uid-a', 'slug-a')]]));

    const result = await service.getEnrichedPersonas(req);

    expect(result.projects[0].projectSlug).toBe('slug-a');
  });

  it('marks a merged project’s tier as resolved', async () => {
    const project = makePersonaProject({ projectUid: 'uid-1', projectSlug: 'slug-1' });
    getPersonas.mockResolvedValueOnce({ projects: [project], personaProjects: {}, error: null });
    const backendProject = { uid: 'uid-1', name: 'Project A', logo_url: null, parent_uid: null, description: null, is_foundation: false };
    getProjectsByIds.mockResolvedValueOnce(new Map([['uid-1', backendProject]]));

    const result = await service.getEnrichedPersonas(req);

    expect(result.projects[0].tierResolved).toBe(true);
  });
});
