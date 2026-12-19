// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { REDDIT_ENTITY_STATUS_UNCONFIRMED_CODE } from '@lfx-one/shared/constants/campaign-reddit-entity-status.constants';
import type { CampaignServiceRedditEntities } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RedditEntitiesPanelComponent } from './reddit-entities-panel.component';

// Wiring only: which action each entity offers, the copy and how an answer reads are table-tested in
// campaign-reddit-entity-status.utils.spec.ts.
describe('RedditEntitiesPanelComponent', () => {
  let fixture: ComponentFixture<RedditEntitiesPanelComponent>;
  const listRedditEntities = vi.fn();
  const updateRedditEntityStatus = vi.fn();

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
    updateRedditEntityStatus.mockReset();
    await TestBed.configureTestingModule({
      imports: [RedditEntitiesPanelComponent],
      providers: [provideNoopAnimations(), { provide: CampaignService, useValue: { listRedditEntities, updateRedditEntityStatus } }],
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

  it('sends nothing until confirmed, then sends with the read ETag, hands the new one up and reads again', () => {
    const etags: string[] = [];
    fixture.componentInstance.etagChanged.subscribe((etag) => etags.push(etag));
    updateRedditEntityStatus.mockReturnValue(
      of({ campaign_id: 'c-1', entity: 'ad_group', entity_id: 'g_1', requested_status: 'PAUSED', outcome: 'APPLIED', deliberately_paused: true, etag: '"6"' })
    );

    click('reddit-entity-action-g_1-PAUSED');
    click('reddit-entity-confirm-cancel');
    expect(el('reddit-entity-confirm-g_1')).toBeNull();
    click('reddit-entity-action-g_1-PAUSED');
    expect(updateRedditEntityStatus).not.toHaveBeenCalled();
    click('reddit-entity-confirm-yes');

    expect(updateRedditEntityStatus).toHaveBeenCalledWith('tlf', 'c-1', 'ad_group', 'g_1', { briefId: 'b-1', status: 'PAUSED', etag: '"5"' });
    expect(etags).toEqual(['"6"', '"5"']);
    expect(listRedditEntities).toHaveBeenCalledTimes(2);
    expect(el('reddit-entities-outcome-applied')?.textContent).toContain('now paused');
  });

  it('says so when LFX recorded no ad groups or ads', () => {
    listRedditEntities.mockReturnValue(of({ ...list, entities: [], entity_count: 0 }));
    fixture.componentInstance['retry']();
    fixture.detectChanges();

    expect(el('reddit-entities-empty')).not.toBeNull();
  });

  it("reads the list again when the row's validator moves while nothing is in flight, so a change is not sent with a dead ETag", () => {
    fixture.componentRef.setInput('rowEtag', '"5"');
    fixture.detectChanges();
    expect(listRedditEntities).toHaveBeenCalledTimes(1);

    fixture.componentRef.setInput('rowEtag', '"9"');
    fixture.detectChanges();
    expect(listRedditEntities).toHaveBeenCalledTimes(2);
  });

  it('says an unconfirmed change may or may not have reached Reddit, and reads again', () => {
    updateRedditEntityStatus.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 503, error: { error: 'x', code: REDDIT_ENTITY_STATUS_UNCONFIRMED_CODE } }))
    );

    click('reddit-entity-action-a_1-ACTIVE');
    click('reddit-entity-confirm-yes');

    expect(el('reddit-entities-outcome-unconfirmed')?.textContent).toContain('Reddit Ads Manager');
    expect(listRedditEntities).toHaveBeenCalledTimes(2);
  });
});
