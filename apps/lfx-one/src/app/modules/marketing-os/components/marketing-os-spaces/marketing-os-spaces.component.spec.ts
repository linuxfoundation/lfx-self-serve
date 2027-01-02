// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MarketingOsPlaybook, MarketingOsSpaceMyDayResponse } from '@lfx-one/shared/interfaces';
import { MarketingOsSpacesService } from '@services/marketing-os-spaces.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { Observable, of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MarketingOsSpacesComponent } from './marketing-os-spaces.component';

describe('MarketingOsSpacesComponent', () => {
  const playbook: MarketingOsPlaybook = {
    slug: 'event-launch-campaign',
    title: 'Event Launch Campaign',
    category: 'Events',
    summary: 'End-to-end event Space across Before, During, and After phases.',
    inputs: [],
    anchorDateField: 'event_date',
    phases: [
      { id: 'pre_event', label: 'Before the Event', summary: 'Pre-event prep', widgets: [] },
      { id: 'during_event', label: 'During the Event', summary: 'Live event', widgets: [] },
      { id: 'post_event', label: 'After the Event', summary: 'Recap', widgets: [] },
    ],
    deliverables: [{ id: 'event_recap', title: 'Event Recap', stage: 3, summary: 'Recap report', blockType: 'event_recap' }],
    routines: [{ id: 'pace', title: 'Weekly pace check', cron: '0 9 * * 1' }],
    actions: [{ id: 'wp', title: 'Create draft', connector: 'wordpress' }],
  };

  const empty: MarketingOsSpaceMyDayResponse = { spaces: [], playbooks: [playbook], tasks: [], milestones: [], alerts: [] };
  const myDay = vi.fn<() => Observable<MarketingOsSpaceMyDayResponse>>();
  let harness: RouterTestingHarness;
  const root = () => harness.routeNativeElement as HTMLElement;

  const show = async (path = '/project/marketing-os/spaces') => {
    harness = await RouterTestingHarness.create(path + '?project=example');
    await harness.fixture.whenStable();
  };

  beforeEach(() => {
    myDay.mockReset().mockReturnValue(of(empty));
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
        { provide: MarketingOsSpacesService, useValue: { myDay } },
        { provide: MarketingOsService, useValue: { session: signal({ foundation: { name: 'Foundation A' } }) } },
      ],
    });
  });

  it('renders My Day empty state with New Space CTA and header navigation', async () => {
    await show('/foundation/marketing-os/spaces');
    expect(root().querySelector('h1')?.textContent?.trim()).toBe('My Day');
    expect(root().querySelector('header')?.textContent).toContain('Foundation A');
    expect(root().querySelector('[data-testid="empty-new-space"]')).not.toBeNull();
    expect(root().querySelector('[data-testid="marketing-os-spaces-new"] a')?.getAttribute('href')).toBe('/foundation/marketing-os/spaces/new?project=example');
  });

  it('renders cross-Space alerts, active Space cards, tasks, and milestones on My Day', async () => {
    myDay.mockReturnValue(
      of({
        ...empty,
        spaces: [
          {
            id: '11111111-1111-4111-8111-111111111111',
            name: 'Developer Summit 2027',
            purpose: 'Flagship conference',
            playbookSlug: 'event-launch-campaign',
            playbookTitle: 'Event Launch Campaign',
            activePhase: 'pre_event',
            agentPaused: false,
            openTasks: 3,
            blockedTasks: 1,
            deliverableCounts: { ready: 2, total: 7 },
            memberCount: 2,
            slackChannel: 'dev-summit',
            nextMilestone: { title: 'Publish registration page', date: '2027-05-01' },
            createdAt: '2027-01-02T00:00:00Z',
            updatedAt: '2027-01-02T00:00:00Z',
          },
        ],
        alerts: [
          {
            id: 'alert-1',
            spaceId: '11111111-1111-4111-8111-111111111111',
            spaceName: 'Developer Summit 2027',
            authorName: 'Space Agent',
            body: 'Registration pace is behind target.',
            actions: [{ label: 'Review draft', tab: 'library' }],
            createdAt: '2027-01-02T09:00:00Z',
          },
        ],
        tasks: [
          {
            id: 'task-1',
            spaceId: '11111111-1111-4111-8111-111111111111',
            spaceName: 'Developer Summit 2027',
            title: 'Confirm workshop capacity',
            status: 'blocked',
            assigneeName: 'Maya Chen',
            dueDate: '2027-04-15',
          },
        ],
        milestones: [
          {
            id: 'ms-1',
            spaceId: '11111111-1111-4111-8111-111111111111',
            spaceName: 'Developer Summit 2027',
            title: 'Publish registration page',
            targetDate: '2027-05-01',
            owner: 'Web Lead',
            status: 'planned',
          },
        ],
      })
    );
    await show();
    expect(root().textContent).toContain('Developer Summit 2027');
    expect(root().textContent).toContain('#dev-summit');
    expect(root().textContent).toContain('Registration pace is behind target.');
    expect(root().textContent).toContain('Confirm workshop capacity');
    expect(root().textContent).toContain('Publish registration page');
  });

  it('shows Playbook templates catalog with phases and Create Space links', async () => {
    await show('/project/marketing-os/spaces/playbooks');
    expect(root().querySelector('h1')?.textContent?.trim()).toBe('Playbook Templates');
    expect(root().textContent).toContain('Before the Event');
    expect(root().textContent).toContain('During the Event');
    expect(root().textContent).toContain('After the Event');
    expect(root().querySelector('[data-testid="use-playbook-event-launch-campaign"]')?.getAttribute('href')).toBe(
      '/project/marketing-os/spaces/new?project=example&playbook=event-launch-campaign'
    );
  });

  it('retries cleanly after a transient error', async () => {
    const req = new Subject<MarketingOsSpaceMyDayResponse>();
    myDay.mockReturnValueOnce(req).mockReturnValueOnce(of(empty));
    await show();
    req.error(new Error('network down'));
    await harness.fixture.whenStable();
    expect(root().querySelector('[role="alert"]')).not.toBeNull();
    root().querySelector<HTMLButtonElement>('[role="alert"] button')?.click();
    await harness.fixture.whenStable();
    expect(myDay).toHaveBeenCalledTimes(2);
    expect(root().querySelector('[role="alert"]')).toBeNull();
  });
});
