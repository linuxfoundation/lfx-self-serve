// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MarketingOsSession } from '@lfx-one/shared/interfaces';
import { MarketingOsService } from '@services/marketing-os.service';
import { beforeEach, describe, expect, it } from 'vitest';

import { MarketingOsSpacePreviewComponent } from './marketing-os-space-preview.component';

describe('MarketingOsSpacePreviewComponent', () => {
  const session = signal<Partial<MarketingOsSession> | null>(null);
  let harness: RouterTestingHarness;

  const root = () => harness.routeNativeElement as HTMLElement;
  const find = (id: string) => root().querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const href = (id: string) => find(id)?.querySelector('a')?.getAttribute('href');
  const show = async () => {
    harness = await RouterTestingHarness.create('/marketing-os/spaces/agntcon-event?project=example');
    await harness.fixture.whenStable();
  };
  const all = (id: string) => [...root().querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  const choose = async (tab: string) => {
    root().querySelector<HTMLElement>(`#marketing-os-space-tab-${tab}`)?.click();
    await harness.fixture.whenStable();
  };

  beforeEach(() => {
    session.set({ features: { brand: true } });
    // The session is the only part of the service these pages may use: any request would throw here.
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'marketing-os', children: [{ path: 'spaces/agntcon-event', component: MarketingOsSpacePreviewComponent }] }]),
        { provide: MarketingOsService, useValue: { session } },
      ],
    });
  });

  it('names the initiative, and links to the pages that already work', async () => {
    await show();
    expect(root().querySelector('h1')?.textContent).toBe('Agntcon Event');
    expect(find('marketing-os-space-eyebrow')?.textContent).toBe('Spaces · Initiative');
    expect(find('marketing-os-space-status')?.textContent).toContain('Preview · Playbooks coming next');
    expect(href('marketing-os-space-brand-manager')).toBe('/marketing-os/spaces/brand-manager?project=example');
    expect(href('marketing-os-space-chat')).toBe('/marketing-os/chat?project=example');
  });

  it('says that the overview is a sample, and lists its four milestones', async () => {
    await show();
    expect(find('marketing-os-space-note')?.textContent).toContain('nothing here is saved or sent');
    expect(find('marketing-os-space-playbook-card')?.textContent).toContain('Event Registration Recovery · v1');
    expect(all('marketing-os-space-milestone').map((item) => item.querySelector('.label-14')?.textContent)).toEqual([
      'Set the checkpoint',
      'Check the gap',
      'Request sign-off',
      'Compare the counts',
    ]);
    expect(root().querySelector('input, textarea, form')).toBeNull();
  });

  it('shows the playbook and the empty work on their own tabs', async () => {
    await show();
    await choose('playbook');
    expect(find('marketing-os-space-overview')).toBeNull();
    expect(find('marketing-os-space-playbook')?.textContent).toContain('never');
    expect(all('marketing-os-space-step').map((step) => step.querySelector('.label-13:not([aria-hidden])')?.textContent)).toEqual([
      '21 days before cutoff',
      '14 days before',
      'Before sending',
      '7 days before',
    ]);
    await choose('work');
    expect(find('marketing-os-space-work-empty')?.textContent).toContain('slide decks');
  });

  it('leaves Brand Manager out where the project has no Brand Book', async () => {
    session.set({ features: { brand: false } });
    await show();
    expect(find('marketing-os-space-brand-manager')).toBeNull();
  });
});
