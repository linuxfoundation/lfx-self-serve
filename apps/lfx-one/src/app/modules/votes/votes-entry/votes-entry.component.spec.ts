// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input, PLATFORM_ID, REQUEST_CONTEXT, signal, TransferState } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { VOTES_REDESIGN_FLAG } from '@lfx-one/shared/constants';
import { FeatureFlagService } from '@services/feature-flag.service';
import { LensService } from '@services/lens.service';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { VotesDashboardComponent } from '../votes-dashboard/votes-dashboard.component';
import { VOTES_LIST_REDESIGN_KEY, VotesEntryComponent } from './votes-entry.component';

@Component({ selector: 'lfx-votes-dashboard', template: '<div data-testid="stub-dashboard" [attr.data-redesign]="redesign()"></div>' })
class StubDashboardComponent {
  public readonly redesign = input(false);
}

describe('VotesEntryComponent', () => {
  let getFlagOverride: ReturnType<typeof vi.fn>;
  let providerReady: ReturnType<typeof signal<boolean>>;
  let flagValue: ReturnType<typeof signal<boolean>>;
  let waitForReady: ReturnType<typeof vi.fn>;
  let getBooleanFlag: ReturnType<typeof vi.fn>;
  let activeLens: ReturnType<typeof signal<string>>;
  let resolveReady: (ready: boolean) => void;

  const create = async (platform: 'browser' | 'server' = 'browser'): Promise<ComponentFixture<VotesEntryComponent>> => {
    TestBed.overrideProvider(PLATFORM_ID, { useValue: platform });
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(VotesEntryComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  };

  const settle = async (fixture: ComponentFixture<VotesEntryComponent>): Promise<void> => {
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  /** `'loading'`, `'v1'` or `'redesign'`: what the entry rendered. */
  const shown = (fixture: ComponentFixture<VotesEntryComponent>): string => {
    const root: HTMLElement = fixture.nativeElement;
    if (root.querySelector('[data-testid="votes-entry-loading"]')) return 'loading';
    const dashboard = root.querySelector('[data-testid="stub-dashboard"]');
    if (!dashboard) return 'nothing';
    return dashboard.getAttribute('data-redesign') === 'true' ? 'redesign' : 'v1';
  };

  const route = (...paths: string[]) => ({ snapshot: { pathFromRoot: paths.map((path) => ({ url: path ? path.split('/').map((p) => ({ path: p })) : [] })) } });

  beforeEach(() => {
    getFlagOverride = vi.fn().mockReturnValue(undefined);
    providerReady = signal(true);
    flagValue = signal(false);
    activeLens = signal('me');
    getBooleanFlag = vi.fn().mockReturnValue(flagValue);
    waitForReady = vi.fn().mockImplementation(() => new Promise<boolean>((resolve) => (resolveReady = resolve)));

    TestBed.overrideComponent(VotesEntryComponent, {
      remove: { imports: [VotesDashboardComponent] },
      add: { imports: [StubDashboardComponent] },
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: FeatureFlagService, useValue: { getFlagOverride, providerReady: providerReady.asReadonly(), getBooleanFlag, waitForReady } },
        { provide: LensService, useValue: { activeLens } },
        { provide: ActivatedRoute, useValue: route('', 'votes', '') },
        { provide: PLATFORM_ID, useValue: 'browser' },
      ],
    });
  });

  it('renders the existing shell when the flag is off', async () => {
    expect(shown(await create())).toBe('v1');
  });

  it('renders the redesign when the flag is on in the Me lens', async () => {
    flagValue.set(true);

    expect(shown(await create())).toBe('redesign');
  });

  it('renders the existing shell in the org lens without consulting a pending flag provider', async () => {
    flagValue.set(true);
    activeLens.set('org');
    providerReady.set(false);

    expect(shown(await create())).toBe('v1');
    expect(getFlagOverride).not.toHaveBeenCalled();
    expect(waitForReady).not.toHaveBeenCalled();
    expect(getBooleanFlag).not.toHaveBeenCalled();
  });

  it('ignores a redesign override on the flat URL in the org lens', async () => {
    activeLens.set('org');
    providerReady.set(false);
    getFlagOverride.mockReturnValue(true);

    expect(shown(await create())).toBe('v1');
    expect(getFlagOverride).not.toHaveBeenCalled();
    expect(waitForReady).not.toHaveBeenCalled();
    expect(getBooleanFlag).not.toHaveBeenCalled();
  });

  for (const prefix of ['foundation', 'project']) {
    it(`renders the redesign on /${prefix}/votes when the flag is on`, async () => {
      flagValue.set(true);
      activeLens.set(prefix);
      TestBed.overrideProvider(ActivatedRoute, { useValue: route(`${prefix}/votes`, '') });

      expect(shown(await create())).toBe('redesign');
    });
  }

  it('renders the existing shell at once on a URL the redesign does not cover', async () => {
    flagValue.set(true);
    TestBed.overrideProvider(ActivatedRoute, { useValue: route('org/votes', '') });

    expect(shown(await create())).toBe('v1');
    expect(getBooleanFlag).not.toHaveBeenCalled();
  });

  it('renders the server decision for a prefixed URL and hands it over', async () => {
    TestBed.overrideProvider(ActivatedRoute, { useValue: route('project/votes', '') });
    TestBed.overrideProvider(REQUEST_CONTEXT, { useValue: { flags: { votesRedesign: true } } });

    const fixture = await create('server');

    expect(shown(fixture)).toBe('redesign');
    expect(TestBed.inject(TransferState).get(VOTES_LIST_REDESIGN_KEY, null)).toEqual({ id: 'project/votes', enabled: true });
    expect(getBooleanFlag).not.toHaveBeenCalled();
  });

  it('renders the existing shell on the server when the server flag is missing', async () => {
    TestBed.overrideProvider(ActivatedRoute, { useValue: route('foundation/votes', '') });

    const fixture = await create('server');

    expect(shown(fixture)).toBe('v1');
    expect(TestBed.inject(TransferState).get(VOTES_LIST_REDESIGN_KEY, null)).toEqual({ id: 'foundation/votes', enabled: false });
  });

  it('keeps the server decision in the browser without asking the provider', async () => {
    TestBed.overrideProvider(ActivatedRoute, { useValue: route('foundation/votes', '') });
    TestBed.overrideProvider(TransferState, {
      useFactory: () => {
        const state = new TransferState();
        state.set(VOTES_LIST_REDESIGN_KEY, { id: 'foundation/votes', enabled: true });
        return state;
      },
    });

    const fixture = await create();

    expect(shown(fixture)).toBe('redesign');
    expect(getBooleanFlag).not.toHaveBeenCalled();
    expect(TestBed.inject(TransferState).hasKey(VOTES_LIST_REDESIGN_KEY)).toBe(false);
  });

  it('reads the flag once the provider becomes ready', async () => {
    providerReady.set(false);
    flagValue.set(true);

    const fixture = await create();
    expect(shown(fixture)).toBe('loading');
    expect(waitForReady).toHaveBeenCalledWith(expect.objectContaining({ flag: VOTES_REDESIGN_FLAG }));

    resolveReady(true);
    await settle(fixture);

    expect(shown(fixture)).toBe('redesign');
  });

  it('falls back to the existing shell when the provider never becomes ready', async () => {
    providerReady.set(false);
    flagValue.set(true);

    const fixture = await create();
    resolveReady(false);
    await settle(fixture);

    expect(shown(fixture)).toBe('v1');
  });

  it('honors a local override without waiting for the provider', async () => {
    getFlagOverride.mockReturnValue(true);
    providerReady.set(false);

    expect(shown(await create())).toBe('redesign');
    expect(waitForReady).not.toHaveBeenCalled();
  });

  it('honors a local override of false even when the flag is on', async () => {
    getFlagOverride.mockReturnValue(false);
    flagValue.set(true);

    expect(shown(await create())).toBe('v1');
  });

  for (const lens of ['me', 'org']) {
    it(`only renders the loading state on the server for the flat URL in the ${lens} lens`, async () => {
      flagValue.set(true);
      activeLens.set(lens);
      providerReady.set(false);

      const fixture = await create('server');

      expect(shown(fixture)).toBe('loading');
      expect(getFlagOverride).not.toHaveBeenCalled();
      expect(waitForReady).not.toHaveBeenCalled();
      expect(getBooleanFlag).not.toHaveBeenCalled();
    });
  }
});
