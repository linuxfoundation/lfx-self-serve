// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getEnrichedPersonas, getPersonas } = vi.hoisted(() => ({ getEnrichedPersonas: vi.fn(), getPersonas: vi.fn() }));

vi.mock('../utils/persona-helper', () => ({
  personaEnrichmentService: { getEnrichedPersonas },
  personaDetectionService: { getPersonas },
}));
vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn() },
}));

import { PersonaController } from './persona.controller';

describe('PersonaController.getUserPersonas', () => {
  beforeEach(() => {
    getEnrichedPersonas.mockReset();
    getPersonas.mockReset();
  });

  // The client's bootstrap request has no `enriched` flag and must not list what the enriched one hides.
  it.each([{}, { enriched: 'true' }])('answers %j with the filtered personas', async (query) => {
    const result = { personas: ['contributor'], projects: [] };
    getEnrichedPersonas.mockResolvedValueOnce(result);
    const res = { json: vi.fn() };
    const req = { query } as unknown as Request;

    await new PersonaController().getUserPersonas(req, res as unknown as Response, vi.fn() as NextFunction);

    expect(res.json).toHaveBeenCalledWith(result);
    expect(getEnrichedPersonas).toHaveBeenCalledWith(req, undefined);
    expect(getPersonas).not.toHaveBeenCalled();
  });
});
