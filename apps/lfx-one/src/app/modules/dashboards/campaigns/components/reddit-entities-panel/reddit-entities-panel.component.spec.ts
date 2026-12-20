// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import type { CampaignServiceRedditEntities, RedditEntityPanelRequest } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RedditAdCreativeFormComponent } from '../reddit-ad-creative-form/reddit-ad-creative-form.component';
import { RedditEntitiesPanelComponent } from './reddit-entities-panel.component';

// Wiring only: which action each entity offers, the copy and how an answer reads are table-tested in
// campaign-reddit-entity-status.utils.spec.ts.
describe('RedditEntitiesPanelComponent', () => {
  let fixture: ComponentFixture<RedditEntitiesPanelComponent>;
  const listRedditEntities = vi.fn();

  const list: CampaignServiceRedditEntities = {
    campaign_id: 'c-1',
    read_at: '2026-12-20T09:30:00Z',
    entity_count: 3,
    truncated: false,
    etag: '"5"',
    entities: [
      { id: 'g_1', kind: 'ad_group', name: 'Kubernetes fans', read_state: 'read', configured_status: 'ACTIVE', deliberately_paused: false },
      { id: 'a_1', kind: 'ad', name: 'Ad one', parent_ad_group_id: 'g_1', read_state: 'read', configured_status: 'PAUSED', deliberately_paused: true },
      { id: 'a_2', kind: 'ad', parent_ad_group_id: 'g_1', read_state: 'unknown', deliberately_paused: false, reason: 'Reddit did not answer.' },
    ],
  };

  const el = (testId: string): HTMLElement | null => (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`);
  const click = (testId: string): void => {
    const target = el(testId);
    (target?.querySelector('button') ?? target)?.click();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    listRedditEntities.mockReset().mockReturnValue(of(list));
    await TestBed.configureTestingModule({
      imports: [RedditEntitiesPanelComponent],
      providers: [provideNoopAnimations(), { provide: CampaignService, useValue: { listRedditEntities } }],
    }).compileComponents();
    fixture = TestBed.createComponent(RedditEntitiesPanelComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
    fixture.componentRef.setInput('campaignId', 'c-1');
    fixture.componentRef.setInput('campaignName', 'KubeCon');
    fixture.detectChanges();
  });

  it('lists each ad group with its ads, marks LFX pauses, and shows an unread entry read-only with its reason', () => {
    expect(listRedditEntities).toHaveBeenCalledWith('tlf', 'b-1', 'c-1');
    expect(el('reddit-entity-action-g_1-PAUSED')?.textContent).toContain('Pause');
    expect(el('reddit-entity-action-a_1-ACTIVE')?.textContent).toContain('Resume');
    expect(el('reddit-entity-held-a_1')).not.toBeNull();
    expect(el('reddit-entity-row-a_2')?.querySelector('button')).toBeNull();
    expect(el('reddit-entity-note-a_2')?.textContent).toContain('Reddit did not answer.');
  });

  it('emits nothing until confirmed, then hands the change to the tab; a re-read drops an open confirmation', () => {
    const requests: string[] = [];
    fixture.componentInstance.changeRequested.subscribe((request) => requests.push(`${request.kind}:${request.id}:${request.status}`));

    click('reddit-entity-action-g_1-PAUSED');
    click('reddit-entity-confirm-cancel');
    expect(el('reddit-entity-confirm-g_1')).toBeNull();
    click('reddit-entity-action-g_1-PAUSED');
    expect(requests).toEqual([]);
    click('reddit-entity-confirm-yes');
    expect(requests).toEqual(['ad_group:g_1:PAUSED']);

    click('reddit-entity-action-a_1-ACTIVE');
    fixture.componentRef.setInput('reloadToken', 1);
    fixture.detectChanges();
    expect(listRedditEntities).toHaveBeenCalledTimes(2);
    expect(el('reddit-entity-confirm-a_1')).toBeNull();
  });

  it('sends nothing, and reads again, when the entity no longer has the status the confirmation was built on', () => {
    const requests: string[] = [];
    fixture.componentInstance.changeRequested.subscribe((request) => requests.push(request.id));
    click('reddit-entity-action-g_1-PAUSED');
    fixture.componentInstance['data'].set({ ...list, entities: [{ ...list.entities[0], configured_status: 'PAUSED' }] });
    click('reddit-entity-confirm-yes');

    expect(requests).toEqual([]);
    expect(listRedditEntities).toHaveBeenCalledTimes(2);
  });

  it('offers Change creative on read ads only where enabled, keeps the typed form through a cancelled confirmation, and hands the change to the tab once confirmed', () => {
    expect(el('reddit-entity-creative-a_1')).toBeNull();
    fixture.componentRef.setInput('creativeEnabled', true);
    fixture.detectChanges();
    expect(el('reddit-entity-creative-g_1')).toBeNull();
    expect(el('reddit-entity-creative-a_2')).toBeNull();

    const requests: RedditEntityPanelRequest[] = [];
    fixture.componentInstance.changeRequested.subscribe((request) => requests.push(request));
    click('reddit-entity-creative-a_1');
    const change = { headline: 'Hi', callToAction: 'Learn More', imageUrl: 'https://events.example.org/b.png' };
    const form = fixture.debugElement.query(By.directive(RedditAdCreativeFormComponent)).componentInstance as RedditAdCreativeFormComponent;
    form.submitted.emit(change);
    fixture.detectChanges();
    expect(el('reddit-entity-creative-form-a_1')?.hidden).toBe(true);
    expect(el('reddit-entity-confirm-a_1')?.textContent).toContain('no display URL');
    expect(document.activeElement).toBe(el('reddit-entity-confirm-yes')?.querySelector('button'));
    expect(requests).toEqual([]);

    // Cancel shows the same form instance again, so what was typed is kept, and focus returns to Review change.
    click('reddit-entity-confirm-cancel');
    expect(el('reddit-entity-creative-form-a_1')?.hidden).toBe(false);
    expect(document.activeElement).toBe(el('reddit-ad-creative-submit')?.querySelector('button'));
    expect(fixture.debugElement.query(By.directive(RedditAdCreativeFormComponent)).componentInstance).toBe(form);

    form.submitted.emit(change);
    fixture.detectChanges();
    click('reddit-entity-confirm-yes');
    expect(requests).toEqual([expect.objectContaining({ id: 'a_1', kind: 'ad', readStatus: 'PAUSED', creative: change })]);
    expect(el('reddit-entity-creative-form-a_1')).toBeNull();
  });

  it('says so when LFX recorded no ad groups or ads', () => {
    listRedditEntities.mockReturnValue(of({ ...list, entities: [], entity_count: 0 }));
    fixture.componentInstance['retry']();
    fixture.detectChanges();

    expect(el('reddit-entities-empty')).not.toBeNull();
  });

  it("shows the tab's change in flight and its outcome, and disables a direction the campaign state refuses, with its reason", () => {
    fixture.componentRef.setInput('pending', {
      id: 'g_1',
      kind: 'ad_group',
      name: 'Kubernetes fans',
      status: 'PAUSED',
      recordOnly: false,
      readStatus: 'ACTIVE',
      question: '',
      confirmLabel: '',
    });
    fixture.componentRef.setInput('outcome', { state: 'unconfirmed', message: 'Check Reddit Ads Manager.', entityId: 'g_1', tone: 'text-amber-700' });
    fixture.detectChanges();
    expect((el('reddit-entity-action-g_1-PAUSED') as HTMLButtonElement).disabled).toBe(true);
    expect(el('reddit-entities-outcome-unconfirmed')?.textContent).toContain('Reddit Ads Manager');

    fixture.componentRef.setInput('pending', null);
    fixture.componentRef.setInput('eligibility', { pause: true, resume: false, reason: 'Needs reconciliation.' });
    fixture.detectChanges();
    expect((el('reddit-entity-action-g_1-PAUSED') as HTMLButtonElement).disabled).toBe(false);
    expect((el('reddit-entity-action-a_1-ACTIVE') as HTMLButtonElement).disabled).toBe(true);
    expect(el('reddit-entities-eligibility')?.textContent).toContain('Needs reconciliation.');
  });
});
