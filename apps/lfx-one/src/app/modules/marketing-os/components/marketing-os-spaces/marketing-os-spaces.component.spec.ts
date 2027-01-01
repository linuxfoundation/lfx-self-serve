// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MarketingOsDayEvent, MarketingOsPlaybook, MarketingOsPlaybookOverview } from '@lfx-one/shared/interfaces';
import { MarketingOsPlaybooksService } from '@services/marketing-os-playbooks.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { Observable, of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MarketingOsSpacesComponent } from './marketing-os-spaces.component';

describe('MarketingOsSpacesComponent', () => {
  const template: MarketingOsPlaybook = {
    slug: 'event-launch-campaign',
    title: 'Event Launch Campaign',
    category: 'Events',
    summary: 'Plan event marketing.',
    inputs: [],
    anchorDateField: 'event_date',
    deliverables: [{ id: 'personas', title: 'Personas', stage: 1, summary: 'Identify audiences', blockType: 'personas' }],
    routines: [{ id: 'watch', title: 'Watch pace', cron: '0 */6 * * *' }],
    actions: [{ id: 'draft', title: 'Create draft', connector: 'wordpress' }],
  };
  const empty: MarketingOsPlaybookOverview = { templates: [], events: [], runs: [] };
  const overview = vi.fn<() => Observable<MarketingOsPlaybookOverview>>();
  const runs = Array.from({ length: 7 }, (_, index) => ({
    id: 'campaign-' + index,
    title: 'Launch ' + index,
    templateSlug: template.slug,
    createdAt: '2026-12-30',
    deliverableCounts: { ready: 0, total: 6 },
    nextMilestone: { title: 'Design', date: '2027-01-12T23:30:00-08:00' },
    milestones: [{ title: 'Task ' + index, date: '2027-01-0' + (7 - index) }],
  }));
  let harness: RouterTestingHarness;
  const root = () => harness.routeNativeElement as HTMLElement;
  const all = (id: string) => [...root().querySelectorAll<HTMLElement>(`[data-testid="marketing-os-spaces-${id}"]`)];
  const href = (id: string) => all(id)[0]?.querySelector('a')?.getAttribute('href');
  const titles = (id: string) => all(id).map((el) => el.querySelector('h3')?.textContent?.trim());
  const show = async (path = '/project/marketing-os/spaces') => {
    harness = await RouterTestingHarness.create(path + '?project=example');
    await harness.fixture.whenStable();
  };

  beforeEach(() => {
    overview.mockReset().mockReturnValue(of(empty));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: ':lens/marketing-os',
            children: [
              { path: 'spaces', component: MarketingOsSpacesComponent },
              { path: 'spaces/playbooks', component: MarketingOsSpacesComponent, data: { playbooks: true } },
            ],
          },
        ]),
        { provide: MarketingOsPlaybooksService, useValue: { overview } },
        { provide: MarketingOsService, useValue: { session: signal({ foundation: { name: 'Foundation A' } }) } },
      ],
    });
  });

  it('keeps the same milestone row and link when an earlier milestone is completed', async () => {
    const changes = new Subject<MarketingOsPlaybookOverview>();
    overview.mockReturnValueOnce(changes);
    await show();
    changes.next({ ...empty, runs });
    await harness.fixture.whenStable();
    const next = all('milestone')[1];
    changes.next({ ...empty, runs: runs.slice(0, 6) });
    await harness.fixture.whenStable();
    expect(all('milestone')[0]).toBe(next);
    expect(href('open-milestone')).toBe('/project/marketing-os/spaces/campaigns/campaign-5?project=example');
  });

  it('keeps the current lens and project across header links and the empty state', async () => {
    await show('/foundation/marketing-os/spaces');
    expect(root().querySelector('h1')?.textContent?.trim()).toBe('My Day');
    expect(root().querySelector('header')?.textContent).toContain('Foundation A');
    expect(all('day')[0].getAttribute('aria-current')).toBe('page');
    expect(href('chat')).toBe('/foundation/marketing-os/chat?project=example');
    expect(href('start')).toBe('/foundation/marketing-os/spaces/playbooks/start/event-launch-campaign?project=example');
    expect(href('browse')).toBe('/foundation/marketing-os/spaces/playbooks?project=example');
    expect(all('no-events')).toHaveLength(1);
    expect(root().textContent).not.toContain('New event');
  });

  it('distinguishes waiting, a failed request, a retry and an empty catalog', async () => {
    const response = new Subject<MarketingOsPlaybookOverview>();
    overview.mockReturnValueOnce(response);
    await show('/project/marketing-os/spaces/playbooks');
    expect(all('loading')).toHaveLength(1);
    expect(all('no-templates')).toHaveLength(0);
    response.error(new Error('internal error'));
    await harness.fixture.whenStable();
    expect(root().querySelector('[role="alert"]')?.textContent).toContain('Couldn’t load playbooks');
    expect(root().textContent).not.toContain('internal error');
    expect(all('no-templates')).toHaveLength(0);
    all('retry')[0].querySelector('button')?.click();
    await harness.fixture.whenStable();
    expect(overview).toHaveBeenCalledTimes(2);
    expect(all('error')).toHaveLength(0);
    expect(all('no-templates')).toHaveLength(1);
  });

  it('shows six runs in server order and the next five dates across every campaign, even without events', async () => {
    overview.mockReturnValue(of({ templates: [template], events: [], runs }));
    await show();
    expect(titles('run')).toEqual(runs.slice(0, 6).map((run) => run.title));
    expect(all('run')[0].closest('[data-dd-privacy="mask"]')?.getAttribute('data-dd-action-name')).toBe('Marketing OS Spaces');
    expect(all('run')[0].textContent).toContain('0/6 deliverables');
    expect(all('run')[0].textContent).toContain('Jan 12, 2027');
    expect(href('open')).toBe('/project/marketing-os/spaces/campaigns/campaign-0?project=example');
    expect(titles('milestone')).toEqual(['Task 6', 'Task 5', 'Task 4', 'Task 3', 'Task 2']);
    expect(all('milestone')[0].textContent).toContain('Jan 1, 2027');
    expect(href('open-milestone')).toBe('/project/marketing-os/spaces/campaigns/campaign-6?project=example');
    expect(all('no-events')).toHaveLength(1);
  });

  it('stops reading My Day on navigation and never invents missing run progress', async () => {
    const delayed = new Subject<MarketingOsPlaybookOverview>();
    const run = { id: 'saved', title: 'Older campaign', templateSlug: 'retired', createdAt: '2026-12-01' };
    overview.mockReturnValueOnce(delayed).mockReturnValueOnce(of({ ...empty, runs: [run] }));
    await show();
    expect(delayed.observed).toBe(true);
    await harness.navigateByUrl('/project/marketing-os/spaces/playbooks?project=example');
    await harness.fixture.whenStable();
    expect(delayed.observed).toBe(false);
    expect(titles('run')).toEqual([run.title]);
    expect(all('run')[0].textContent).not.toMatch(/deliverables|Next|undefined/);
    expect(href('open')).toBe('/project/marketing-os/spaces/campaigns/saved?project=example');
  });

  it('links every template by slug and keeps all runs in the catalog', async () => {
    const paid = { ...template, slug: 'keywords-ad-campaign', title: 'Keywords & Paid Search Campaign', category: 'Paid Acquisition' };
    overview.mockReturnValue(of({ templates: [paid, template], events: [], runs }));
    await show('/project/marketing-os/spaces/playbooks');
    expect(all('playbooks')[0].getAttribute('aria-current')).toBe('page');
    expect(all('day')[0].getAttribute('href')).toBe('/project/marketing-os/spaces?project=example');
    expect(titles('template')).toEqual([paid.title, template.title]);
    expect(all('template')[0].textContent).toContain('LFX Built-in');
    expect(all('template')[0].querySelector('lfx-ui-badge[title]')?.getAttribute('title')).toBe(paid.category);
    expect(all('template')[0].textContent).toContain('Paid Acquisition');
    expect(all('template')[0].textContent).toMatch(/1 deliverable\s*·\s*1 routine\s*·\s*1 action/);
    expect(href('run-playbook')).toBe('/project/marketing-os/spaces/playbooks/start/keywords-ad-campaign?project=example');
    expect(href('start')).toBe('/project/marketing-os/spaces/playbooks/start/event-launch-campaign?project=example');
    expect(all('run')).toHaveLength(7);
    expect(href('open')).toBe('/project/marketing-os/spaces/campaigns/campaign-0?project=example');
    expect(all('milestone')).toHaveLength(0);
  });

  it('prioritizes the private watch and orders proposed invitations independently', async () => {
    const early: MarketingOsDayEvent = {
      id: 'a',
      title: 'Earlier invitation',
      send: '2027-02-01',
      readings: [],
      threshold: null,
      conflicts: ['other'],
      pace: { alert: false, gap: 0 },
      method: { tagLink: true, checkAudience: true },
      done: [],
    };
    const watched = {
      ...early,
      id: 'b',
      title: 'Watched launch',
      send: '2027-02-02',
      readings: [{ actual: 9, target: 10 }],
      threshold: 5,
      conflicts: [],
      pace: { alert: true, gap: 1 },
    };
    overview.mockReturnValue(of({ ...empty, events: [early, watched] }));
    await show();
    expect(titles('event')).toEqual([watched.title, early.title]);
    expect(root().textContent).toContain('Check the tracking link.');
    expect(all('event')[0].textContent).toContain('1 registration behind pace');
    expect(all('event')[0].textContent).toContain('Private watch');
    expect(all('event')[1].textContent).toContain('Possible overlap');
    expect(all('invitation')[0].textContent).toContain(early.title);
    expect(all('no-events')).toHaveLength(0);
  });
});
