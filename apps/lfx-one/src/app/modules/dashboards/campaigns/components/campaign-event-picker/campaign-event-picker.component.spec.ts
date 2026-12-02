// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { UiComboboxComponent } from '@shared/uikit/combobox/combobox.component';
import type { CampaignUpcomingEvent, CampaignUpcomingEventsResult } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@shared/services/campaign.service';
import { Observable, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CampaignEventPickerComponent } from './campaign-event-picker.component';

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
const BUILD_DAY: CampaignUpcomingEvent = { id: '12', name: 'Build Day', url: 'https://events.example.org/build-day/', startDate: '2027-01-20', virtual: true };

describe('CampaignEventPickerComponent', () => {
  let fixture: ComponentFixture<CampaignEventPickerComponent>;
  const getUpcomingEvents = vi.fn<(slug: string) => Observable<CampaignUpcomingEventsResult>>();
  const picked = vi.fn();
  const unavailable = vi.fn();
  const unmatched = vi.fn();

  beforeEach(async () => {
    for (const mock of [getUpcomingEvents, picked, unavailable, unmatched]) {
      mock.mockReset();
    }
    getUpcomingEvents.mockReturnValue(of({ events: [BUILD_DAY, JAPAN], stale: false }));
    await TestBed.configureTestingModule({
      imports: [CampaignEventPickerComponent],
      providers: [{ provide: CampaignService, useValue: { getUpcomingEvents } }],
    }).compileComponents();
  });

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  async function render(inputs: { projectSlug?: string; selectedUrl?: string } = {}): Promise<void> {
    fixture = TestBed.createComponent(CampaignEventPickerComponent);
    fixture.componentRef.setInput('projectSlug', inputs.projectSlug ?? 'tlf');
    fixture.componentRef.setInput('selectedUrl', inputs.selectedUrl ?? '');
    fixture.componentInstance.picked.subscribe(picked);
    fixture.componentInstance.unavailable.subscribe(unavailable);
    fixture.componentInstance.unmatched.subscribe(unmatched);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  /** The component's own handler, as the combobox calls it with the picked row's value. */
  function pick(url: string | null): void {
    (fixture.componentInstance as unknown as { onValueChange(value: string | null): void }).onValueChange(url);
  }

  interface Internals {
    options(): { url: string; label: string }[];
    selectedValue(): string | null;
  }
  const internals = (): Internals => fixture.componentInstance as unknown as Internals;

  it('offers each upcoming event by name, dates and place, in the order served', async () => {
    await render();

    expect(getUpcomingEvents).toHaveBeenCalledWith('tlf');
    expect(host().querySelector('[data-testid="campaign-event-picker-combobox"]')).not.toBeNull();
    expect(internals().options()).toEqual([
      { url: BUILD_DAY.url, label: 'Build Day · Jan 20, 2027 · Virtual' },
      { url: JAPAN.url, label: 'Synthetic Summit Japan · Dec 7–9, 2026 · Tokyo, Japan' },
    ]);
    expect(unavailable).not.toHaveBeenCalled();
  });

  it('reports the picked event, once', async () => {
    await render();

    pick(JAPAN.url);

    expect(picked).toHaveBeenCalledTimes(1);
    expect(picked).toHaveBeenCalledWith(JAPAN);
  });

  it('shows the confirmed event again when the parent holds or cancels a pick, so the same pick can be made again', async () => {
    await render({ selectedUrl: JAPAN.url });
    const combobox = fixture.debugElement.query(By.directive(UiComboboxComponent)).componentInstance as UiComboboxComponent;

    // The operator chooses Build Day in the combobox; the parent asks to start over and keeps Japan.
    combobox.value.set(BUILD_DAY.url);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(picked).toHaveBeenCalledWith(BUILD_DAY);
    expect(combobox.value(), 'the combobox kept showing the held pick').toBe(JAPAN.url);

    combobox.value.set(BUILD_DAY.url);
    fixture.detectChanges();
    expect(picked, 'choosing the same event again after a cancel emitted nothing').toHaveBeenCalledTimes(2);
  });

  it('keeps showing a pick the parent accepted', async () => {
    await render({ selectedUrl: JAPAN.url });
    const combobox = fixture.debugElement.query(By.directive(UiComboboxComponent)).componentInstance as UiComboboxComponent;
    picked.mockImplementation((event: CampaignUpcomingEvent) => fixture.componentRef.setInput('selectedUrl', event.url));

    combobox.value.set(BUILD_DAY.url);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(combobox.value()).toBe(BUILD_DAY.url);
    expect(picked).toHaveBeenCalledTimes(1);
  });

  it('shows the page in use as the picked event, however the address is written, and does not report it as a new pick', async () => {
    await render({ selectedUrl: 'http://www.events.example.org/Synthetic-Summit-Japan?utm_source=x' });

    expect(internals().selectedValue()).toBe(JAPAN.url);
    expect(unmatched).not.toHaveBeenCalled();

    pick(JAPAN.url);
    expect(picked).not.toHaveBeenCalled();
  });

  it('ignores a value that is not one of the events', async () => {
    await render();

    pick('https://events.example.org/unknown/');
    pick(null);

    expect(picked).not.toHaveBeenCalled();
  });

  it('says so when the page in use is not a listed event', async () => {
    await render({ selectedUrl: 'https://community.example.org/day/' });

    expect(unmatched).toHaveBeenCalledWith('https://community.example.org/day/');
    expect(internals().selectedValue()).toBeNull();
  });

  it('shows a loading line until the list arrives', async () => {
    const pending = new Subject<CampaignUpcomingEventsResult>();
    getUpcomingEvents.mockReturnValue(pending.asObservable());
    await render();

    expect(host().querySelector('[data-testid="campaign-event-picker-loading"]')).not.toBeNull();
    expect(unavailable).not.toHaveBeenCalled();

    pending.next({ events: [JAPAN], stale: false });
    fixture.detectChanges();

    expect(host().querySelector('[data-testid="campaign-event-picker-loading"]')).toBeNull();
    expect(host().querySelector('[data-testid="campaign-event-picker-combobox"]')).not.toBeNull();
  });

  it('reports the list unavailable when it fails to load, and renders nothing in its place', async () => {
    getUpcomingEvents.mockReturnValue(throwError(() => new Error('503')));
    await render();

    expect(unavailable).toHaveBeenCalled();
    expect(host().querySelector('[data-testid="campaign-event-picker-combobox"]')).toBeNull();
    expect(host().querySelector('[data-testid="campaign-event-picker-loading"]')).toBeNull();
  });

  it('reports an empty list as unavailable too', async () => {
    getUpcomingEvents.mockReturnValue(of({ events: [], stale: false }));
    await render();

    expect(unavailable).toHaveBeenCalled();
    expect(host().querySelector('[data-testid="campaign-event-picker-combobox"]')).toBeNull();
  });

  it('says when the list may be out of date', async () => {
    getUpcomingEvents.mockReturnValue(of({ events: [JAPAN], stale: true }));
    await render();

    expect(host().querySelector('[data-testid="campaign-event-picker-stale"]')).not.toBeNull();
  });

  it('does not ask for the list without a project', async () => {
    await render({ projectSlug: '' });

    expect(getUpcomingEvents).not.toHaveBeenCalled();
  });
});
