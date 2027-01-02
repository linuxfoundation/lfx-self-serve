// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

const { getPersonas } = vi.hoisted(() => ({ getPersonas: vi.fn() }));

vi.mock('../services/persona-detection.service', () => ({
  PersonaDetectionService: class {
    public getPersonas = getPersonas;
  },
}));
vi.mock('../services/persona-enrichment.service', () => ({ PersonaEnrichmentService: class {} }));
vi.mock('../services/logger.service', () => ({ logger: { debug: vi.fn(), warning: vi.fn() } }));

import { resolvePersonaForSsr } from './persona-helper';

describe('resolvePersonaForSsr', () => {
  // Detection lists every project, readable or not, so none of it may reach the server-rendered page.
  it('hands server rendering no project lists on a visit with no persona cookie', async () => {
    getPersonas.mockResolvedValueOnce({
      personas: ['contributor'],
      organizations: [],
      projects: [{ projectUid: 'uid-a' }],
      personaProjects: { contributor: [{ projectUid: 'uid-a' }] },
      error: null,
    });
    const res = { cookie: vi.fn() } as unknown as Response;

    const result = await resolvePersonaForSsr({ headers: {} } as Request, res);

    expect(result).toEqual({ persona: 'contributor', personas: ['contributor'], organizations: [] });
  });
});
