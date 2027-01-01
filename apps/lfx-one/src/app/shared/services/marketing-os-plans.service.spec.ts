// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import type { MarketingOsPlanDocument } from '@lfx-one/shared/interfaces';
import { firstValueFrom, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { MarketingOsPlansService } from './marketing-os-plans.service';
import { MarketingOsService } from './marketing-os.service';

describe('MarketingOsPlansService', () => {
  const id = '0a8a45a7-bd33-488a-ad24-a186e0865216';
  const blank = { state: 'unanswered', text: '' } as const;
  const doc: MarketingOsPlanDocument = {
    owner: true,
    canEdit: true,
    sharedRevision: null,
    plan: {
      id,
      name: 'Community launch',
      period: { kind: 'Open-ended', start: null, end: null },
      status: 'Draft',
      revision: 1,
      summary: '',
      costs: [],
      decisions: [],
      milestones: [],
      answers: {
        objective: blank,
        audience: blank,
        measures: blank,
        campaigns: blank,
        channels: blank,
        budget: blank,
        team: blank,
        calendar: blank,
      },
    },
    sources: { brief: '', materials: [], references: [] },
  };
  function setup(data: unknown) {
    const get = vi.fn(() => of(data));
    TestBed.configureTestingModule({ providers: [{ provide: MarketingOsService, useValue: { get } }] });
    return { service: TestBed.inject(MarketingOsPlansService), get };
  }
  it('filters catalog entries and refuses unknown material before requesting private text', async () => {
    const { service, get } = setup({ canCreate: true, plans: [{ id }, { id: 'missing' }] });
    expect((await firstValueFrom(service.list())).plans).toEqual([{ id }]);
    await expect(firstValueFrom(service.open('missing'))).rejects.toThrow('Reopen');
    await expect(firstValueFrom(service.source(doc, id))).rejects.toThrow('Reopen');
    expect(get).toHaveBeenCalledTimes(1);
  });
  it('shows only completed undecided changes to the owner', async () => {
    const turn = { id, state: 'done', disposition: null, proposals: [{ topic: 'summary', text: 'Forum' }] };
    const { service, get } = setup({ turns: [turn, { ...turn, state: 'pending' }, { ...turn, proposals: [] }, { ...turn, disposition: 'declined' }] });
    expect(await firstValueFrom(service.suggestions(doc))).toEqual([turn]);
    await expect(firstValueFrom(service.suggestions({ ...doc, owner: false }))).rejects.toThrow('Reopen');
    expect(get).toHaveBeenCalledTimes(1);
  });
});
