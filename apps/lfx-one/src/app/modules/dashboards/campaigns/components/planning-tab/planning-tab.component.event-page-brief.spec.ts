// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { provideRouter } from '@angular/router';
import { CAMPAIGN_SAVED_BRIEF_TIMEOUT_MS } from '@lfx-one/shared/constants';
import type { CampaignBriefLoadResult, CampaignBriefOutput, CampaignEventBriefMatch, CampaignProgramTypeOption, SSEEvent } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { ProjectContextService } from '@services/project-context.service';
import { MessageService } from 'primeng/api';
import { EMPTY, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { PlanningTabComponent } from './planning-tab.component';

/** The real component with nothing rendered, for the tests that read state only (`.claude/rules/unit-test-cost.md`). */
@Component({ selector: 'lfx-planning-tab-state', template: '' })
class PlanningTabStateComponent extends PlanningTabComponent {}

/**
 * Finding an event's saved briefs by its page (#7859). Wiring only: which briefs match, and which key a generated brief
 * takes, are `campaign-event-brief.utils` and `campaign-brief-edition.utils`.
 */
describe('PlanningTabComponent saved briefs of an event page', () => {
  const PAGE = 'https://events.example.org/con-europe/co-located-events/tofu-day/';
  const DATES = 'March 15, 2027';

  interface Internals {
    briefForm: FormGroup;
    emailEditForm: FormGroup;
    enterEmailEditMode(): void;
    step: { set(value: string): void };
    eventDetails(): { slug: string } | null;
    savedBrief(): CampaignBriefOutput | null;
    mustChooseSavedBrief(): boolean;
    proceedHeld(): boolean;
    reviewSavedBriefAnnouncement(): string;
    onUrlInput(): void;
    handleSSEEvent(event: SSEEvent): void;
    onProceedToImplementation(): void;
  }

  let fixture: ComponentFixture<PlanningTabComponent>;
  let listEventBriefs: Mock;
  let proceeded: Mock;
  const internals = (): Internals => fixture.componentInstance as unknown as Internals;
  const all = (testId: string): HTMLElement[] => [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`)];

  const match = (eventSlug: string, dates = DATES): CampaignEventBriefMatch => ({ eventSlug, name: 'Tofu Day', dates, platforms: [] });
  const stored = (slug: string, dates = DATES, eventPageUrl = PAGE): CampaignBriefLoadResult => ({
    status: 'loaded',
    briefId: `id-${slug}`,
    etag: 'W/"1"',
    approved: true,
    brief: {
      eventDetails: { name: 'Tofu Day', dates, slug, eventPageUrl },
      structuredCopy: null,
      keywords: [],
      selectedPlatforms: ['google-ads'],
    } as unknown as CampaignBriefOutput,
  });

  async function render(): Promise<void> {
    TestBed.tick();
    await fixture.whenStable();
  }

  /** The generator's `event` message, with its own wording for the slug, then `done`. */
  async function generate(slug: string, dates = DATES): Promise<void> {
    internals().handleSSEEvent({ type: 'event', data: { name: 'Tofu Day', dates, slug } } as SSEEvent);
    internals().handleSSEEvent({ type: 'done', data: '' } as SSEEvent);
    await render();
  }

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(new Date('2026-12-29T00:00:00Z'));
    await TestBed.configureTestingModule({
      imports: [PlanningTabComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ProjectContextService,
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    }).compileComponents();
    const service = TestBed.inject(CampaignService);
    listEventBriefs = vi.fn();
    vi.spyOn(service, 'listEventBriefs').mockImplementation(listEventBriefs);
    vi.spyOn(service, 'loadBrief').mockImplementation((slug) => of(stored(slug)));
    const context = TestBed.inject(ProjectContextService);
    context.setRouteLensKind('foundation');
    context.setFoundation({ uid: 'foundation-a-uid', slug: 'foundation-a', name: 'Foundation A' }, false);
  });

  async function mount(component: Type<PlanningTabComponent>): Promise<void> {
    fixture = TestBed.createComponent(component);
    fixture.componentRef.setInput('programTypeConfig', { id: 'events', label: 'Events' } as CampaignProgramTypeOption);
    proceeded = vi.fn();
    fixture.componentInstance.proceedToImplementation.subscribe(proceeded);
    await render();
  }

  afterEach(() => {
    fixture?.destroy();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  async function enterPage(url = PAGE): Promise<void> {
    internals().briefForm.controls['url'].setValue(url);
    internals().onUrlInput();
    vi.advanceTimersByTime(500);
    await render();
  }

  it('offers the brief saved for the page before anything is generated, and keeps its key for the next generation', async () => {
    await mount(PlanningTabStateComponent);
    listEventBriefs.mockReturnValue(of({ briefs: [match('tofu-day-europe-2027')] }));

    await enterPage();
    expect(listEventBriefs).toHaveBeenCalledWith('foundation-a', PAGE, 'paid-marketing', '');
    expect(internals().savedBrief()?.eventDetails.slug).toBe('tofu-day-europe-2027');

    await generate('tofu-day-con-europe');
    expect(internals().eventDetails()?.slug).toBe('tofu-day-europe-2027');

    // Another event on the same path: its page is asked for, and the first one's offer does not outlive the change.
    listEventBriefs.mockReturnValue(EMPTY);
    await enterPage(`${PAGE}?id=6`);
    expect(listEventBriefs).toHaveBeenLastCalledWith('foundation-a', `${PAGE}?id=6`, 'paid-marketing', '');
    expect(internals().savedBrief()).toBeNull();

    // The same path on another site has the same key, before and after generating, and the brief there names this page.
    listEventBriefs.mockReturnValue(of({ briefs: [] }));
    await enterPage(PAGE.replace('events.', 'other.'));
    expect(internals().savedBrief()).toBeNull();
    const asked = new Subject<{ briefs: CampaignEventBriefMatch[] }>();
    listEventBriefs.mockReturnValue(asked);
    await generate('tofu-day');
    expect(internals().proceedHeld()).toBe(true);
    asked.next({ briefs: [] });
    asked.complete();
    expect(internals().proceedHeld()).toBe(false);
    expect(internals().savedBrief()).toBeNull();

    // A site's home page names no key, and is still asked for.
    await enterPage('https://con.example.org/');
    expect(listEventBriefs).toHaveBeenLastCalledWith('foundation-a', 'https://con.example.org/', 'paid-marketing', '');

    // A check that never answers lets go of Proceed in the end, and a discarded brief takes its check with it.
    listEventBriefs.mockReturnValue(new Subject());
    await generate('con');
    expect(internals().proceedHeld()).toBe(true);
    vi.advanceTimersByTime(CAMPAIGN_SAVED_BRIEF_TIMEOUT_MS);
    expect(internals().proceedHeld()).toBe(false);
    expect(internals().reviewSavedBriefAnnouncement()).toContain('Could not check');
    await generate('con');
    expect(internals().proceedHeld()).toBe(true);
    fixture.componentInstance.reset();
    expect(internals().proceedHeld()).toBe(false);

    // A date corrected in an editor that Proceed closes starts the check again, for the generator's wording in that year too.
    listEventBriefs.mockReturnValue(of({ briefs: [] }));
    await enterPage(PAGE.replace('con-europe', 'con-asia'));
    await generate('tofu-day-asia-2027');
    const again = new Subject<{ briefs: CampaignEventBriefMatch[] }>();
    listEventBriefs.mockReturnValue(again);
    internals().enterEmailEditMode();
    internals().emailEditForm.controls['dates'].setValue('March 20, 2028');
    internals().onProceedToImplementation();
    expect(proceeded).not.toHaveBeenCalled();
    again.next({ briefs: [] });
    again.complete();
    expect(vi.mocked(TestBed.inject(CampaignService).loadBrief).mock.calls.map(([slug]) => slug)).toContain('tofu-day-asia-2028');
  });

  it('says when the page could not be asked, and drops a list for an edition that is not the one generated', async () => {
    await mount(PlanningTabStateComponent);
    const service = TestBed.inject(CampaignService);
    vi.spyOn(service, 'loadBrief').mockReturnValue(of({ status: 'none', briefId: null, brief: null, etag: null, approved: false }));
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    listEventBriefs.mockReturnValue(of({ briefs: [match('tofu-day-con-europe-2027'), match('tofu-day-europe-2027')] }));
    await enterPage();
    expect(internals().mustChooseSavedBrief()).toBe(true);

    listEventBriefs.mockReturnValue(throwError(() => new Error('502')));
    await generate('tofu-day', 'March 20, 2028');
    expect(internals().mustChooseSavedBrief()).toBe(false);
    expect(internals().reviewSavedBriefAnnouncement()).toContain('Could not check');
    expect(logged).toHaveBeenCalled();

    listEventBriefs.mockReturnValue(of({ briefs: [match('tofu-day-con-europe-2027'), match('tofu-day-europe-2027')] }));
    await generate('tofu-day', 'March 20, 2028');
    expect(internals().mustChooseSavedBrief()).toBe(false);
    expect(internals().reviewSavedBriefAnnouncement()).toBe('');

    // One brief of the list is this edition's: with the page out of reach, it is offered rather than dropped with the rest.
    listEventBriefs.mockReturnValue(of({ briefs: [match('tofu-day-europe-2027'), match('tofu-summit-2028', 'March 20, 2028')] }));
    await enterPage(`${PAGE}?id=7`);
    expect(internals().mustChooseSavedBrief()).toBe(true);
    listEventBriefs.mockReturnValue(throwError(() => new Error('502')));
    const none: CampaignBriefLoadResult = { status: 'none', briefId: null, brief: null, etag: null, approved: false };
    const opened = new Subject<CampaignBriefLoadResult>();
    vi.spyOn(service, 'loadBrief').mockImplementation((slug) => (slug === 'tofu-summit-2028' ? opened : of(none)));
    await generate('tofu-day', 'March 20, 2028');
    expect(internals().proceedHeld()).toBe(true);
    opened.next(stored('tofu-summit-2028', 'March 20, 2028', `${PAGE}?id=7`));
    opened.complete();
    expect(internals().proceedHeld()).toBe(false);
    expect(internals().savedBrief()?.eventDetails.slug).toBe('tofu-summit-2028');
  });

  it('lists several briefs of the page, and holds Proceed until one is chosen, which a late lookup does not undo', async () => {
    await mount(PlanningTabComponent);
    const briefs = [match('tofu-day-con-europe-2027'), match('tofu-day-europe-2027')];
    const late = new Subject<{ briefs: CampaignEventBriefMatch[] }>();
    listEventBriefs.mockReturnValueOnce(of({ briefs })).mockReturnValue(late);

    await enterPage();
    await generate('tofu-day');
    expect(internals().savedBrief()).toBeNull();
    expect(all('planning-saved-brief-choice')).toHaveLength(2);
    internals().onProceedToImplementation();
    expect(proceeded).not.toHaveBeenCalled();

    // A choice that does not open keeps the list, says so, and runs the check it stopped again.
    const choose = (index: number): void => all('planning-saved-brief-choose')[index].querySelector('button')?.click();
    const loadBrief = vi.spyOn(TestBed.inject(CampaignService), 'loadBrief').mockReturnValue(throwError(() => new Error('502')));
    const asked = listEventBriefs.mock.calls.length;
    choose(0);
    expect(internals().reviewSavedBriefAnnouncement()).toContain('could not be opened');
    expect(listEventBriefs).toHaveBeenCalledTimes(asked + 1);
    await render();
    expect(all('planning-saved-brief-choice')).toHaveLength(2);

    const opened = new Subject<CampaignBriefLoadResult>();
    loadBrief.mockReturnValue(opened);
    choose(0);
    late.next({ briefs: [briefs[1]] });
    opened.next(stored(briefs[0].eventSlug));
    opened.complete();
    await render();
    expect(all('planning-saved-brief-choice')).toHaveLength(0);
    internals().onProceedToImplementation();
    expect(proceeded.mock.calls[0][0].eventDetails.slug).toBe('tofu-day-con-europe-2027');
  });
});
