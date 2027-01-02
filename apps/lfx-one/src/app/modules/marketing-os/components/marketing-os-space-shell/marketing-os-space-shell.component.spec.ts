// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MarketingOsSpace } from '@lfx-one/shared/interfaces';
import { MarketingOsSpacesService } from '@services/marketing-os-spaces.service';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MarketingOsSpaceShellComponent } from './marketing-os-space-shell.component';

describe('MarketingOsSpaceShellComponent', () => {
  const spaceId = '11111111-1111-4111-8111-111111111111';
  const baseSpace: MarketingOsSpace = {
    id: spaceId,
    name: 'Developer Summit 2027',
    purpose: 'Bring 2,000 developers together.',
    playbookSlug: 'event-launch-campaign',
    playbookTitle: 'Event Launch Campaign',
    activePhase: 'pre_event',
    inputs: { event_date: '2027-06-15' },
    sourceExtract: null,
    agentName: 'Space Agent',
    agentInstructions: '',
    agentPaused: false,
    createdBy: 'alex',
    archivedAt: null,
    createdAt: '2027-01-02T00:00:00Z',
    updatedAt: '2027-01-02T00:00:00Z',
    playbook: {
      slug: 'event-launch-campaign',
      title: 'Event Launch Campaign',
      category: 'Events',
      summary: 'End-to-end event Space',
      inputs: [],
      anchorDateField: 'event_date',
      phases: [
        { id: 'pre_event', label: 'Before the Event', summary: 'Pre-event prep', widgets: [] },
        { id: 'during_event', label: 'During the Event', summary: 'Live event', widgets: [] },
        { id: 'post_event', label: 'After the Event', summary: 'Post-event recap', widgets: [] },
      ],
      deliverables: [],
      routines: [],
      actions: [],
    },
    members: [{ personId: 'alex', displayName: 'Alex Lead', role: 'owner', addedBy: 'alex', addedAt: '2027-01-02T00:00:00Z' }],
    messages: [
      {
        id: '22222222-2222-4222-8222-222222222222',
        seq: 1,
        parentMessageId: null,
        authorType: 'agent',
        authorId: 'space-agent',
        authorName: 'Space Agent',
        body: 'Welcome to Developer Summit 2027.',
        mentions: [],
        linkedRefs: [],
        actions: [],
        status: 'completed',
        createdAt: '2027-01-02T00:00:00Z',
      },
    ],
    tasks: [
      {
        id: '33333333-3333-4333-8333-333333333333',
        phase: 'pre_event',
        title: 'Confirm workshop capacity',
        description: '',
        status: 'todo',
        assigneeType: 'person',
        assigneeId: 'alex',
        assigneeName: 'Alex Lead',
        dueDate: '2027-05-10',
        milestoneId: null,
        sourceMessageId: '22222222-2222-4222-8222-222222222222',
        createdBy: 'alex',
        createdAt: '2027-01-02T00:00:00Z',
        updatedAt: '2027-01-02T00:00:00Z',
      },
    ],
    milestones: [
      {
        id: '44444444-4444-4444-8444-444444444444',
        phase: 'pre_event',
        title: 'Publish registration page',
        targetDate: '2027-05-01',
        owner: 'Web Lead',
        status: 'planned',
        deliverableKey: 'landing_page',
        notes: '',
      },
    ],
    artifacts: [
      {
        id: '55555555-5555-4555-8555-555555555555',
        phase: 'post_event',
        artifactKey: 'event_recap',
        kind: 'deliverable',
        title: 'Event Recap & Impact Report',
        summary: 'Consolidated recap',
        status: 'draft',
        bodyMd: '# Event Recap',
        version: 1,
        approvedBy: null,
        approvedAt: null,
        sourceMessageId: null,
        createdBy: 'alex',
        createdAt: '2027-01-02T00:00:00Z',
        updatedAt: '2027-01-02T00:00:00Z',
      },
    ],
    decisions: [],
    routines: [
      {
        id: '66666666-6666-4666-8666-666666666666',
        routineKey: 'pace',
        title: 'Weekly pace check',
        cadence: 'weekly',
        cron: '0 9 * * 1',
        instructions: 'Monitor registrations',
        status: 'active',
        nextRunAt: null,
        lastRunAt: null,
        lastSummary: '',
        ownerPersonId: 'alex',
      },
    ],
    routineRuns: [],
    slack: {
      channelId: 'C_DEV',
      channelName: 'dev-summit',
      notifyProactive: true,
      notifyApprovals: true,
      linkedBy: 'alex',
      linkedAt: '2027-01-02T00:00:00Z',
    },
  };

  const mockService = {
    get: vi.fn(() => of(baseSpace)),
    playbooks: vi.fn(() => of({ playbooks: [baseSpace.playbook!] })),
    postMessage: vi.fn(() => of(baseSpace)),
    update: vi.fn(() => of(baseSpace)),
    updateTask: vi.fn(() => of(baseSpace)),
    createArtifact: vi.fn(() => of(baseSpace)),
    approveArtifact: vi.fn(() => of(baseSpace)),
    runRoutine: vi.fn(() => of(baseSpace)),
    disconnectSlack: vi.fn(() => of({ ...baseSpace, slack: null })),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'spaces/:spaceId', component: MarketingOsSpaceShellComponent }]),
        { provide: MarketingOsSpacesService, useValue: mockService },
      ],
    });
  });

  it('opens on Chat by default and navigates cleanly across all 6 Space screens', async () => {
    const harness = await RouterTestingHarness.create(`/spaces/${spaceId}`);
    await harness.fixture.whenStable();
    const el = harness.routeNativeElement as HTMLElement;

    expect(el.querySelector('[data-testid="space-title"]')?.textContent?.trim()).toBe('Developer Summit 2027');
    expect(el.querySelector('[data-testid="space-chat-panel"]')).not.toBeNull();

    for (const [tab, testId] of [
      ['overview', 'space-overview-tab'],
      ['tasks', 'space-tasks-tab'],
      ['calendar', 'space-calendar-tab'],
      ['library', 'space-library-tab'],
      ['people', 'space-people-tab'],
    ] as const) {
      el.querySelector<HTMLButtonElement>(`[data-testid="space-tab-${tab}"]`)?.click();
      await harness.fixture.whenStable();
      expect(el.querySelector(`[data-testid="${testId}"]`)).not.toBeNull();
    }
  });
});
