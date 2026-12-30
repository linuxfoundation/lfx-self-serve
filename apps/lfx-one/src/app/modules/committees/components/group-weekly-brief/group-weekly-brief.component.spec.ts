// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, signal, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Committee, Project, WeeklyBrief, WeeklyBriefActionItem, WeeklyBriefCurrentResponse, WeeklyBriefStatusLine } from '@lfx-one/shared/interfaces';
import { FeatureFlagService } from '@services/feature-flag.service';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectService } from '@services/project.service';
import { UserService } from '@services/user.service';
import { WeeklyBriefService } from '@services/weekly-brief.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { ConfirmationService, MessageService, ToastMessageOptions } from 'primeng/api';
import { Observable, of, Subject, throwError, NEVER } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { WeeklyBriefCardComponent } from '../weekly-brief-card/weekly-brief-card.component';
import { GroupWeeklyBriefComponent } from './group-weekly-brief.component';

/** State-only subclass: the status view model needs no DOM. */
@Component({ selector: 'lfx-group-weekly-brief-state', template: '' })
class StateOnlyBriefComponent extends GroupWeeklyBriefComponent {
  public readonly statusForTest = this.status;
  public readonly emailReasonForTest = this.emailReason;
  public readonly slackHintForTest = this.slackHint;
  public readonly emailBlockedForTest = this.emailBlocked;

  public notifyForTest(message: ToastMessageOptions): void {
    this.notify(message);
  }
}

type ServiceMock = Record<'getWeeklyBrief' | 'saveWeeklyBrief' | 'shareWeeklyBrief' | 'shareWeeklyBriefToSlack', ReturnType<typeof vi.fn>>;

function service(): ServiceMock {
  return TestBed.inject(WeeklyBriefService) as unknown as ServiceMock;
}

function byTestId(id: string): HTMLElement | null {
  return document.querySelector(`[data-testid="${id}"]`);
}

const COMMITTEE = { uid: 'c-1', name: 'TAC', project_uid: 'p-1', project_slug: 'example-project' } as Committee;
const THROTTLE = { generates_used: 1, generates_limit: 2, regenerations_used: 0, regenerations_limit: 3, window_resets_at: '2026-08-09T00:00:00Z' };

function brief(overrides: Partial<WeeklyBrief> = {}): WeeklyBrief {
  return {
    uid: 'b-1',
    committee_uid: 'c-1',
    window_start: '2026-08-02T00:00:00Z',
    window_end: '2026-08-08T23:59:59Z',
    state: 'generated',
    brief_text: 'The group met twice.',
    source_refs: [],
    prompt_version: 'v1',
    model: 'm',
    regeneration_count: 0,
    private_source_present: false,
    created_at: '2026-08-08T00:00:00Z',
    updated_at: '2026-08-08T00:00:00Z',
    revision: 1,
    ...overrides,
  };
}

interface AiReads {
  statusLine?: WeeklyBriefStatusLine;
  items?: WeeklyBriefActionItem[];
  project?: Partial<Project>;
  groupProject?: Partial<Project>;
}

async function setup<T extends GroupWeeklyBriefComponent>(
  type: Type<T>,
  response: Observable<WeeklyBriefCurrentResponse>,
  canEdit = true,
  ai: AiReads = {}
): Promise<ComponentFixture<T>> {
  const getWeeklyBrief = vi.fn(() => response);
  await TestBed.configureTestingModule({
    imports: [type],
    providers: [
      provideRouter([]),
      {
        provide: WeeklyBriefService,
        useValue: {
          getWeeklyBrief,
          getStatusLine: vi.fn(() => of({ status_line: ai.statusLine ?? null })),
          getActionItems: vi.fn(() => of({ items: ai.items ?? [] })),
          listWeeklyBriefs: vi.fn(() => of({ data: [] })),
          saveWeeklyBrief: vi.fn(() => of({})),
          shareWeeklyBrief: vi.fn(() => of({ total_recipients: 4 })),
          shareWeeklyBriefToSlack: vi.fn(() => of({})),
        },
      },
      { provide: ProjectContextService, useValue: { activeProject: signal(ai.project ?? null) } },
      { provide: ProjectService, useValue: { getProject: vi.fn(() => of(ai.groupProject ?? null)) } },
      { provide: FeatureFlagService, useValue: { getBooleanFlag: vi.fn(() => signal(true)) } },
      { provide: MessageService, useValue: { add: vi.fn() } },
      { provide: UiToastService, useValue: { show: vi.fn() } },
      ConfirmationService,
      { provide: UserService, useValue: { impersonating: signal(false) } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(type);
  fixture.componentRef.setInput('committee', COMMITTEE);
  fixture.componentRef.setInput('canEdit', canEdit);
  await fixture.whenStable();
  return fixture;
}

describe('GroupWeeklyBriefComponent status', () => {
  const cases: [string, Observable<WeeklyBriefCurrentResponse>, string | null][] = [
    ['a generated brief shows the card', of({ brief: brief(), throttle: THROTTLE }), null],
    ['a quiet week', of({ brief: brief({ state: 'error', error_reason: 'no_sources' }), throttle: THROTTLE }), 'quiet'],
    ['a failed generation', of({ brief: brief({ state: 'error' }), throttle: THROTTLE }), 'error'],
    ['no brief yet', of({ brief: null, throttle: THROTTLE }), 'empty'],
    ['a failed load', throwError(() => new Error('503')), 'unavailable'],
  ];

  it.each(cases)('%s', async (_name, response, key) => {
    const fixture = await setup(StateOnlyBriefComponent, response);
    expect(fixture.componentInstance.statusForTest()?.key ?? null).toBe(key);
  });

  it('shows the generating state, and offers Refresh once the poll gives up', async () => {
    const fixture = await setup(StateOnlyBriefComponent, of({ brief: brief({ state: 'generating' }), throttle: THROTTLE }));
    const component = fixture.componentInstance;
    expect(component.statusForTest()).toEqual(expect.objectContaining({ key: 'generating', actionLabel: '' }));
    component.pollTimedOut.set(true);
    expect(component.statusForTest()).toEqual(
      expect.objectContaining({ key: 'generating', actionLabel: 'Refresh', action: 'retry', text: 'This is taking longer than expected.' })
    );
    fixture.destroy();
  });

  it('drops the generates-used line from the empty state and explains a used-up generate', async () => {
    const fixture = await setup(StateOnlyBriefComponent, of({ brief: null, throttle: THROTTLE }));
    expect(fixture.componentInstance.statusForTest()).toEqual(expect.objectContaining({ actionLabel: 'Generate Brief', action: 'generate', footnote: '' }));
    fixture.componentRef.setInput('canEdit', false);
    expect(fixture.componentInstance.statusForTest()).toEqual(expect.objectContaining({ actionLabel: '', footnote: '' }));
  });

  it('explains a disabled Generate once the weekly generates run out', async () => {
    const used = { ...THROTTLE, generates_used: THROTTLE.generates_limit };
    const fixture = await setup(StateOnlyBriefComponent, of({ brief: null, throttle: used }));
    expect(fixture.componentInstance.statusForTest()).toEqual(expect.objectContaining({ actionDisabled: true, footnote: 'Weekly generate limit reached' }));
  });

  it('disables Try again and explains why once regenerations run out', async () => {
    const used = { ...THROTTLE, regenerations_used: 3 };
    const fixture = await setup(StateOnlyBriefComponent, of({ brief: brief({ state: 'error' }), throttle: used }));
    expect(fixture.componentInstance.statusForTest()).toEqual(expect.objectContaining({ actionDisabled: true, footnote: 'Weekly regeneration limit reached' }));
  });

  it('skips the current-activity fan-out even for a board, since the redesign has no tally', async () => {
    const fixture = await setup(StateOnlyBriefComponent, of({ brief: brief(), throttle: THROTTLE }));
    fixture.componentRef.setInput('committee', { ...COMMITTEE, uid: 'c-2', category: 'Board' });
    await fixture.whenStable();
    expect(fixture.componentInstance.isGoverningBoardCommittee()).toBe(true);
    expect(service().getWeeklyBrief).toHaveBeenLastCalledWith('c-2', { includeCurrentActivity: false });
  });
});

describe('GroupWeeklyBriefComponent toasts', () => {
  it('shows the brief toasts with the uikit toast in the meetings redesign style', async () => {
    const fixture = await setup(StateOnlyBriefComponent, of({ brief: brief(), throttle: THROTTLE }));
    const show = TestBed.inject(UiToastService).show as ReturnType<typeof vi.fn>;
    fixture.componentInstance.notifyForTest({ severity: 'success', summary: 'Sent', detail: 'Brief sent to the committee Slack channel.' });
    fixture.componentInstance.notifyForTest({ severity: 'error', summary: 'Share failed', detail: 'Try again.' });
    fixture.componentInstance.notifyForTest({ severity: 'warn', summary: 'Empty brief', detail: 'Brief text cannot be empty.' });
    expect(show.mock.calls.map(([config]) => config)).toEqual([
      { variant: 'dark', message: 'Brief sent to the committee Slack channel.' },
      { variant: 'error', position: 'bottom-center', message: 'Share failed', description: 'Try again.' },
      { variant: 'warning', position: 'bottom-center', message: 'Empty brief', description: 'Brief text cannot be empty.' },
    ]);
    expect(TestBed.inject(MessageService).add).not.toHaveBeenCalled();
  });
});

describe('GroupWeeklyBriefComponent share hints', () => {
  it('explains a missing mailing list and Slack webhook, and blocks the email share', async () => {
    const fixture = await setup(StateOnlyBriefComponent, of({ brief: brief(), throttle: THROTTLE }));
    expect(fixture.componentInstance.emailBlockedForTest()).toBe(true);
    expect(fixture.componentInstance.emailReasonForTest()).toBe('No mailing list configured for this committee');
    expect(fixture.componentInstance.slackHintForTest()).toBe('No Slack webhook configured for this committee');
  });

  it('asks a group writer without project-writer access to contact an administrator', async () => {
    const fixture = await setup(StateOnlyBriefComponent, of({ brief: brief(), throttle: THROTTLE }));
    fixture.componentRef.setInput('committee', { ...COMMITTEE, has_mailing_list: true, has_slack_webhook: true });
    expect(fixture.componentInstance.emailReasonForTest()).toBe('Only project writers can email the brief to group members. Ask a project administrator.');
    fixture.componentRef.setInput('canShareWeeklyBriefByEmail', true);
    expect(fixture.componentInstance.emailBlockedForTest()).toBe(false);
    expect(fixture.componentInstance.emailReasonForTest()).toBe('');
  });
});

describe('GroupWeeklyBriefComponent render', () => {
  it('renders the brief with its week, private-source note and manager controls', async () => {
    const fixture = await setup(GroupWeeklyBriefComponent, of({ brief: brief({ private_source_present: true }), throttle: THROTTLE }));
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('#group-weekly-brief-title')?.textContent).toContain('Weekly brief');
    expect(el.querySelector('[data-testid="group-weekly-brief-body"]')?.textContent).toContain('The group met twice.');
    expect(el.querySelector('[data-testid="group-weekly-brief-week"]')?.textContent?.trim()).toBe(fixture.componentInstance.weekLabel());
    expect(el.querySelector('[data-testid="group-weekly-brief-private"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="group-weekly-brief-menu-trigger"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="group-weekly-brief-rating"]')).not.toBeNull();
  });

  it('hides the menu and rating from members who cannot edit', async () => {
    const fixture = await setup(GroupWeeklyBriefComponent, of({ brief: brief(), throttle: THROTTLE }), false);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[data-testid="group-weekly-brief-menu-trigger"]')).toBeNull();
    expect(el.querySelector('[data-testid="group-weekly-brief-rating"]')).toBeNull();
  });

  it('answers a WeeklyBriefCardComponent query, so the overview can read its brief', async () => {
    const fixture = await setup(GroupWeeklyBriefComponent, of({ brief: brief(), throttle: THROTTLE }));
    expect(fixture.debugElement.injector.get(WeeklyBriefCardComponent)).toBe(fixture.componentInstance);
  });
});

describe('GroupWeeklyBriefComponent modals', () => {
  it('validates the edit modal, then saves and closes it', async () => {
    const fixture = await setup(GroupWeeklyBriefComponent, of({ brief: brief(), throttle: THROTTLE }));
    fixture.componentInstance.onEdit();
    await fixture.whenStable();
    expect(byTestId('group-weekly-brief-edit-dialog')).not.toBeNull();

    const textarea = byTestId('group-weekly-brief-edit-text')?.querySelector('textarea') as HTMLTextAreaElement;
    expect(textarea.value).toBe('The group met twice.');
    textarea.value = '   ';
    textarea.dispatchEvent(new Event('input'));
    byTestId('group-weekly-brief-edit-save')?.querySelector('button')?.click();
    await fixture.whenStable();
    expect(byTestId('group-weekly-brief-edit-dialog')?.textContent).toContain('Brief text cannot be empty.');
    expect(service().saveWeeklyBrief).not.toHaveBeenCalled();

    textarea.value = 'Edited text';
    textarea.dispatchEvent(new Event('input'));
    byTestId('group-weekly-brief-edit-save')?.querySelector('button')?.click();
    await fixture.whenStable();
    expect(service().saveWeeklyBrief).toHaveBeenCalledWith('c-1', { brief_text: 'Edited text', revision: 1 });
    expect(fixture.componentInstance.editMode()).toBe(false);
    expect(byTestId('group-weekly-brief-edit-dialog')).toBeNull();
  });

  it('keeps the edit modal open while a save runs', async () => {
    const fixture = await setup(GroupWeeklyBriefComponent, of({ brief: brief(), throttle: THROTTLE }));
    const pending = new Subject<unknown>();
    service().saveWeeklyBrief.mockReturnValue(pending);
    fixture.componentInstance.onEdit();
    await fixture.whenStable();
    byTestId('group-weekly-brief-edit-save')?.querySelector('button')?.click();
    await fixture.whenStable();
    expect(byTestId('ui-modal-close')).toBeNull();
    byTestId('group-weekly-brief-edit-text')
      ?.querySelector('textarea')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect(byTestId('group-weekly-brief-edit-dialog')).not.toBeNull();
    pending.next({});
    pending.complete();
    await fixture.whenStable();
    expect(byTestId('group-weekly-brief-edit-dialog')).toBeNull();
  });

  it('cancelling the edit modal leaves edit mode', async () => {
    const fixture = await setup(GroupWeeklyBriefComponent, of({ brief: brief(), throttle: THROTTLE }));
    fixture.componentInstance.onEdit();
    await fixture.whenStable();
    byTestId('group-weekly-brief-edit-cancel')?.querySelector('button')?.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.editMode()).toBe(false);
  });

  it.each([
    ['email', 'onShareToMailingList', 'Email Group Members', 'shareWeeklyBrief'],
    ['slack', 'onShareToSlack', 'Share to Slack', 'shareWeeklyBriefToSlack'],
  ] as const)('confirms the %s share before sending the brief on screen', async (_channel, open, heading, call) => {
    const fixture = await setup(GroupWeeklyBriefComponent, of({ brief: brief({ revision: 4 }), throttle: THROTTLE }));
    fixture.componentInstance[open]();
    await fixture.whenStable();
    expect(byTestId('group-weekly-brief-share-dialog')?.textContent).toContain(heading);
    expect(service()[call]).not.toHaveBeenCalled();
    byTestId('group-weekly-brief-share-send')?.querySelector('button')?.click();
    await fixture.whenStable();
    expect(service()[call]).toHaveBeenCalledWith('c-1', 4);
    expect(byTestId('group-weekly-brief-share-dialog')).toBeNull();
  });
});

describe('GroupWeeklyBriefComponent shared layout (#7928)', () => {
  const LINE: WeeklyBriefStatusLine = { status: 'at_risk', risk_count: 2, decision_count: 3, headline: 'Charter review is late' };
  const ITEM: WeeklyBriefActionItem = { uid: 'i-1', text: 'Review the charter', owner_group: 'community', source_brief_uid: 'b-1', committee_uid: 'c-1' };
  const response = () => of({ brief: brief(), throttle: THROTTLE });

  async function render(ai: AiReads): Promise<HTMLElement> {
    const fixture = await setup(GroupWeeklyBriefComponent, response(), true, ai);
    fixture.detectChanges();
    return fixture.nativeElement;
  }
  const statusText = (el: HTMLElement) => el.querySelector('[data-testid="brief-summary-status"]')?.textContent ?? '';

  it('shows the verdict and risk count for a group whose project is in formation', async () => {
    const el = await render({ statusLine: LINE, project: { uid: 'p-1', stage: 'Formation - Exploratory' } });
    expect(statusText(el)).toContain('At risk');
    expect(statusText(el)).toContain('2 risks');
    expect(statusText(el)).not.toContain('decisions');
    expect(statusText(el)).toContain('Charter review is late');
  });

  it.each([
    ['an active project', { uid: 'p-1', stage: 'Active' }],
    ['a formation project other than the group’s', { uid: 'p-2', stage: 'Formation - Exploratory' }],
    ['no project read', undefined],
  ])('shows the headline and counts with no verdict for %s', async (_name, project) => {
    const el = await render({ statusLine: LINE, project });
    expect(statusText(el)).not.toMatch(/On track|At risk|Off track/);
    expect(statusText(el)).toContain('2 risks · 3 decisions');
    expect(statusText(el)).toContain('Charter review is late');
  });

  it('reads the group’s own project for the verdict when another project is active', async () => {
    const el = await render({
      statusLine: LINE,
      project: { uid: 'p-2', stage: 'Active' },
      groupProject: { uid: 'p-1', stage: 'Formation - Exploratory' },
    });
    expect(statusText(el)).toContain('At risk');
  });

  it('keeps the action items while a new revision’s are being read', async () => {
    const fixture = await setup(GroupWeeklyBriefComponent, response(), true, { items: [ITEM] });
    const api = TestBed.inject(WeeklyBriefService) as unknown as Record<'getWeeklyBrief' | 'getActionItems', ReturnType<typeof vi.fn>>;
    api.getWeeklyBrief.mockReturnValue(of({ brief: brief({ revision: 2 }), throttle: THROTTLE }));
    api.getActionItems.mockReturnValue(NEVER);
    fixture.componentInstance.onRetry();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.getActionItems).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.querySelector('[data-testid="group-weekly-brief-action-items"]')?.textContent).toContain('Review the charter');
  });

  it.each([
    ['fails', brief({ revision: 2, state: 'error' }), 0],
    ['is empty', brief({ revision: 2, state: 'empty', brief_text: '' }), 0],
    ['is still generating', brief({ revision: 2, state: 'generating' }), 1],
  ])('keeps action items only while they can still apply: the brief %s', async (_name, next, kept) => {
    const fixture = await setup(GroupWeeklyBriefComponent, response(), true, { items: [ITEM] });
    const api = TestBed.inject(WeeklyBriefService) as unknown as { getWeeklyBrief: ReturnType<typeof vi.fn> };
    api.getWeeklyBrief.mockReturnValue(of({ brief: next, throttle: THROTTLE }));
    fixture.componentInstance.onRetry();
    await fixture.whenStable();
    expect(fixture.componentInstance.actionItems()).toHaveLength(kept);
  });

  it('keeps the brief’s text out of click-action names', async () => {
    const el = await render({});
    expect(el.querySelector('section')?.getAttribute('data-dd-action-name')).toBe('Weekly brief card');
  });

  it('looks the group’s project up by uid when the slug is withheld', async () => {
    const fixture = await setup(GroupWeeklyBriefComponent, response(), true, { statusLine: LINE });
    fixture.componentRef.setInput('committee', { ...COMMITTEE, project_slug: undefined });
    await fixture.whenStable();
    const projects = TestBed.inject(ProjectService) as unknown as { getProject: ReturnType<typeof vi.fn> };
    expect(projects.getProject).toHaveBeenLastCalledWith('p-1', false, expect.anything());
  });

  it('reads no action items for a viewer who cannot manage the group', async () => {
    const fixture = await setup(GroupWeeklyBriefComponent, response(), false, { items: [ITEM] });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="group-weekly-brief-action-items"]')).toBeNull();
    expect((TestBed.inject(WeeklyBriefService) as unknown as { getActionItems: ReturnType<typeof vi.fn> }).getActionItems).not.toHaveBeenCalled();
  });

  it('hides the status line when the extraction fails, and keeps the brief', async () => {
    const el = await render({});
    expect(el.querySelector('[data-testid="brief-summary-status"]')).toBeNull();
    expect(el.querySelector('[data-testid="group-weekly-brief-body"]')?.textContent).toContain('The group met twice.');
  });

  it('shows the AI chip, the updated date and the action items in their own card', async () => {
    const el = await render({ items: [ITEM] });
    expect(el.querySelector('[data-testid="brief-summary-chip"]')?.textContent).toContain('AI-generated');
    expect(el.querySelector('[data-testid="brief-summary-footer"]')?.textContent).toContain('Updated');
    expect(el.querySelector('[data-testid="group-weekly-brief-action-items"]')?.textContent).toContain('Review the charter');
  });

  it('shows no action-items card when there are none', async () => {
    const el = await render({});
    expect(el.querySelector('[data-testid="group-weekly-brief-action-items"]')).toBeNull();
  });
});
