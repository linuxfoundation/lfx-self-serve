// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MarketingOsCampaignRun } from '@lfx-one/shared/interfaces';
import { MarketingOsPlaybooksService } from '@services/marketing-os-playbooks.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MarketingOsCampaignWorkspaceComponent } from './marketing-os-campaign-workspace.component';

describe('MarketingOsCampaignWorkspaceComponent', () => {
  const campaign: MarketingOsCampaignRun = {
    id: 'forum',
    title: 'Spring Forum',
    templateSlug: 'event-launch-campaign',
    createdAt: '2026-12-30',
    inputs: { event_date: '2027-04-28' },
    template: {
      slug: 'event-launch-campaign',
      title: 'Event Launch Campaign',
      category: 'Events',
      summary: 'Launch',
      anchorDateField: 'event_date',
      inputs: [],
      deliverables: [],
      routines: [],
      actions: [{ id: 'draft', title: 'Landing page', connector: 'wordpress' }],
    },
    deliverables: [
      { id: 'personas', title: 'Personas', summary: 'Audience', stage: 1, status: 'empty', content: '' },
      { id: 'email', title: 'Email', summary: 'Invite', stage: 2, status: 'draft', content: '- **Forum** <strong>Draft only</strong>' },
    ],
  };
  const path = (id: string) => '/project/marketing-os/spaces/campaigns/' + id + '?project=example';
  const run = vi.fn();
  let harness: RouterTestingHarness;
  const root = () => harness.routeNativeElement as HTMLElement;
  const panel = () => root().querySelector('[role="tabpanel"]');
  const choose = (id: string) => {
    root()
      .querySelector<HTMLButtonElement>('#campaign-tab-' + id)
      ?.click();
    harness.detectChanges();
  };
  beforeEach(() => {
    run.mockReset().mockReturnValue(of(campaign));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'project/marketing-os', children: [{ path: 'spaces/campaigns/:runId', component: MarketingOsCampaignWorkspaceComponent }] }]),
        { provide: MarketingOsService, useValue: { session: () => null } },
        { provide: MarketingOsPlaybooksService, useValue: { run, overview: () => throwError(() => new Error()) } },
      ],
    });
  });

  it('reopens a saved campaign independently of sidebar availability, with read-only staged content', async () => {
    harness = await RouterTestingHarness.create(path('forum'));
    expect(run).toHaveBeenCalledWith('forum');
    expect(root().textContent).toContain('Anchor date 2027-04-28');
    expect(panel()?.textContent).toContain('Stage 1 · Personas');
    choose('email');
    expect(panel()?.textContent).toContain('Stage 2 · Email');
    expect(panel()?.textContent).toContain('<strong>Draft only</strong>');
    expect(panel()?.querySelector('li strong')?.textContent).toBe('Forum');
    expect(panel()?.querySelectorAll('strong')).toHaveLength(1);
    expect(panel()?.querySelector('textarea,button')).toBeNull();
    choose('actions');
    expect(panel()?.textContent).toContain('wordpress');
    expect(panel()?.querySelector('button')).toBeNull();
    expect(root().querySelector('[data-testid="campaign-all-playbooks"] a')?.getAttribute('href')).toBe(
      '/project/marketing-os/spaces/playbooks?project=example'
    );
  });

  it('removes previous data during a run switch, ignores stale results and offers recovery on denied access', async () => {
    harness = await RouterTestingHarness.create(path('forum'));
    const pending = new Subject<MarketingOsCampaignRun>();
    run.mockReturnValueOnce(pending).mockReturnValueOnce(throwError(() => new Error('Denied')));
    await harness.navigateByUrl(path('pending'));
    expect(root().textContent).toContain('Opening campaign workspace…');
    expect(root().textContent).not.toContain(campaign.title);
    await harness.navigateByUrl(path('denied'));
    pending.next(campaign);
    harness.detectChanges();
    expect(root().querySelector('[role="alert"]')).toBeTruthy();
    expect(root().textContent).toContain('Back to Playbooks');
    expect(root().textContent).not.toContain(campaign.title);
    expect(panel()).toBeNull();
  });
});
