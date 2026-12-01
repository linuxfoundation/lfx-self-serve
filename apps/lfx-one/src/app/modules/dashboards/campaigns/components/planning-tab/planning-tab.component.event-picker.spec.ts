// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { provideRouter } from '@angular/router';
import type { CampaignEventEntryMode, CampaignProgramTypeOption, CampaignUpcomingEvent } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { ProjectContextService } from '@services/project-context.service';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { PlanningTabComponent } from './planning-tab.component';

/**
 * Choosing the event on Plan: an events campaign picks it from the upcoming events, and typing a
 * URL stays one click away for an event that is not listed.
 */
describe('PlanningTabComponent event picker', () => {
  let fixture: ComponentFixture<PlanningTabComponent>;
  let getUpcomingEvents: Mock;

  const eventsProgram: CampaignProgramTypeOption = {
    id: 'events',
    label: 'Events',
    breadcrumbLabel: 'Events',
    urlLabel: 'Event Page URL',
    urlPlaceholder: 'https://events.example.org/your-event/',
    urlHelp: 'Paste any event page.',
    goalLabel: 'Event conversions',
    audiencePlaceholder: 'Enter target audience',
    valuePropPlaceholder: 'Enter value proposition',
  };

  const JAPAN: CampaignUpcomingEvent = {
    id: '31',
    name: 'Synthetic Summit Japan',
    url: 'https://events.example.org/synthetic-summit-japan/',
    startDate: '2026-12-07',
    endDate: '2026-12-09',
    city: 'Tokyo',
    country: 'Japan',
    virtual: false,
  };

  interface Internals {
    briefForm: FormGroup;
    eventEntry(): CampaignEventEntryMode;
    showEventPicker(): boolean;
    onEventPicked(event: CampaignUpcomingEvent): void;
    onEventUnmatched(): void;
  }
  const internals = (): Internals => fixture.componentInstance as unknown as Internals;
  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const urlInput = (): HTMLInputElement | null => host().querySelector<HTMLInputElement>('[data-testid="planning-url-input"]');
  const click = (testId: string): void => {
    host().querySelector<HTMLElement>(`[data-testid="${testId}"]`)?.click();
    fixture.detectChanges();
  };

  async function render(inputs: { program?: CampaignProgramTypeOption; deliveryType?: string } = {}): Promise<void> {
    fixture = TestBed.createComponent(PlanningTabComponent);
    fixture.componentRef.setInput('programTypeConfig', inputs.program ?? eventsProgram);
    if (inputs.deliveryType) {
      fixture.componentRef.setInput('deliveryType', inputs.deliveryType);
    }
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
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

    const campaignService = TestBed.inject(CampaignService);
    getUpcomingEvents = vi.fn().mockReturnValue(of({ events: [JAPAN], stale: false }));
    vi.spyOn(campaignService, 'getUpcomingEvents').mockImplementation(getUpcomingEvents);

    const projectContextService = TestBed.inject(ProjectContextService);
    projectContextService.setRouteLensKind('foundation');
    projectContextService.setFoundation({ uid: 'foundation-a-uid', slug: 'foundation-a', name: 'Foundation A' }, false);
  });

  it('offers the upcoming events first on an events campaign, with the URL field one click away', async () => {
    await render();

    expect(getUpcomingEvents).toHaveBeenCalledWith('foundation-a');
    expect(host().querySelector('[data-testid="planning-event-picker"]')).not.toBeNull();
    expect(urlInput(), 'the URL field is shown beside the picker').toBeNull();

    click('planning-event-enter-url');

    expect(host().querySelector('[data-testid="planning-event-picker"]')).toBeNull();
    expect(urlInput()).not.toBeNull();

    click('planning-event-pick');
    expect(host().querySelector('[data-testid="planning-event-picker"]')).not.toBeNull();
  });

  it("writes the picked event's page into the url control, as if it had been pasted", async () => {
    await render();

    internals().onEventPicked(JAPAN);
    fixture.detectChanges();

    const url = internals().briefForm.controls['url'];
    expect(url.value).toBe(JAPAN.url);
    expect(url.dirty).toBe(true);
    expect(host().querySelector('[data-testid="planning-event-picker-url"]')?.textContent).toContain(JAPAN.url);
  });

  it('shows the URL field when the page already in the form is not a listed event', async () => {
    await render();
    internals().briefForm.controls['url'].setValue('https://community.example.org/day/');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(internals().eventEntry()).toBe('url');
    expect(urlInput()?.value).toBe('https://community.example.org/day/');
  });

  it('does not undo a deliberate return to the picker', async () => {
    await render();
    click('planning-event-enter-url');
    click('planning-event-pick');

    internals().onEventUnmatched();

    expect(internals().eventEntry()).toBe('pick');
  });

  it('falls back to the URL field, and says why, when the events cannot be listed', async () => {
    getUpcomingEvents.mockReturnValue(throwError(() => new Error('503')));
    await render();

    expect(internals().showEventPicker()).toBe(false);
    expect(urlInput()).not.toBeNull();
    expect(host().querySelector('[data-testid="planning-event-list-unavailable"]')).not.toBeNull();
    expect(host().querySelector('[data-testid="planning-event-pick"]'), 'a list that cannot be loaded is still offered').toBeNull();
  });

  it('offers the events again on Try again, once the list can be read', async () => {
    getUpcomingEvents.mockReturnValue(throwError(() => new Error('503')));
    await render();
    expect(internals().showEventPicker(), 'fixture precondition').toBe(false);

    getUpcomingEvents.mockReturnValue(of({ events: [JAPAN], stale: false }));
    click('planning-event-list-retry');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(internals().showEventPicker()).toBe(true);
    expect(host().querySelector('[data-testid="planning-event-picker"]')).not.toBeNull();
    expect(host().querySelector('[data-testid="planning-event-list-unavailable"]')).toBeNull();
  });

  it('starts the next brief on the picker again after a failed list or a switch to the URL field', async () => {
    getUpcomingEvents.mockReturnValue(throwError(() => new Error('503')));
    await render();
    expect(internals().showEventPicker(), 'fixture precondition').toBe(false);

    getUpcomingEvents.mockReturnValue(of({ events: [JAPAN], stale: false }));
    fixture.componentInstance.reset();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(internals().showEventPicker(), 'a failed list outlived the brief it failed for').toBe(true);

    click('planning-event-enter-url');
    expect(internals().eventEntry(), 'fixture precondition').toBe('url');
    fixture.componentInstance.reset();
    fixture.detectChanges();
    expect(internals().eventEntry(), 'a switch to the URL field carried into the next brief').toBe('pick');
  });

  it('offers no picker on a program that is not events, a survey or a newsletter', async () => {
    await render({ program: { ...eventsProgram, id: 'education' } });
    expect(internals().showEventPicker()).toBe(false);
    expect(urlInput()).not.toBeNull();
    expect(host().querySelector('[data-testid="planning-event-pick"]')).toBeNull();

    await render({ deliveryType: 'survey' });
    expect(internals().showEventPicker()).toBe(false);

    await render({ deliveryType: 'newsletter' });
    expect(internals().showEventPicker()).toBe(false);

    expect(getUpcomingEvents).not.toHaveBeenCalled();
  });
});
