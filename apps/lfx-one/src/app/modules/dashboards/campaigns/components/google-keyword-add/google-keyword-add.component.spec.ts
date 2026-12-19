// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CampaignKeywordTargetingService } from '@services/campaign-keyword-targeting.service';
import { CampaignNegativeKeywordsService } from '@services/campaign-negative-keywords.service';
import { ConfirmationService } from 'primeng/api';

import { GoogleKeywordAddComponent } from './google-keyword-add.component';

// State only (no DOM): the wiring from staged rows and the ad-group choice to the service call. The rules themselves are
// `campaign-google-keyword-add.utils.spec.ts`'s.
@Component({ selector: 'lfx-google-keyword-add-state', template: '', providers: [ConfirmationService] })
class StateOnlyGoogleKeywordAdd extends GoogleKeywordAddComponent {
  public readonly exposedCanAdd = this.canAdd;
  public readonly exposedNeedsAdGroup = this.needsAdGroup;
  public readonly exposedHeldReason = this.heldReason;
  public stage(text: string): void {
    this.form.controls['draft'].setValue(text);
    this.stageDraft();
  }
  public pickAdGroup(id: string): void {
    this.form.controls['adGroup'].setValue(id);
  }
  public setBid(row: number, bid: string): void {
    this.form.controls[`bid-${this.rowIds()[row]}`].setValue(bid);
  }
  public remove(row: number): void {
    this.removeEntry(row);
  }
  public confirm(): void {
    this.confirmAdd();
  }
}

describe('GoogleKeywordAddComponent', () => {
  const addGoogle = vi.fn();

  function create(adGroups: { id: string; name: string }[], keywordActionRunning = false): StateOnlyGoogleKeywordAdd {
    TestBed.configureTestingModule({
      imports: [StateOnlyGoogleKeywordAdd],
      providers: [
        { provide: CampaignKeywordTargetingService, useValue: { googleAdditions: signal({}), pendingWrites: signal({}), addGoogle } },
        { provide: CampaignNegativeKeywordsService, useValue: { pendingWrites: signal({}), reservations: signal({}) } },
      ],
    });
    const fixture = TestBed.createComponent(StateOnlyGoogleKeywordAdd);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
    fixture.componentRef.setInput('campaignId', 'c-1');
    fixture.componentRef.setInput('campaignName', 'KubeCon Search');
    fixture.componentRef.setInput('adGroups', adGroups);
    fixture.componentRef.setInput('keywordActionRunning', keywordActionRunning);
    const component = fixture.componentInstance;
    // Accept the confirmation at once.
    const confirmation = fixture.debugElement.injector.get(ConfirmationService);
    vi.spyOn(confirmation, 'confirm').mockImplementation((c) => {
      c.accept?.();
      return confirmation;
    });
    return component;
  }

  beforeEach(() => addGoogle.mockReset());

  it('holds the add until an ad group is chosen when the campaign has several, then sends to it', () => {
    const component = create([
      { id: '10', name: 'Event' },
      { id: '11', name: 'Topics' },
    ]);
    component.stage('  kube   con ');
    expect(component.exposedNeedsAdGroup()).toBe(true);
    expect(component.exposedCanAdd()).toBe(false);

    component.pickAdGroup('11');
    component.confirm();
    expect(addGoogle).toHaveBeenCalledWith(
      expect.objectContaining({ campaignId: 'c-1', adGroupId: '11', entries: [{ text: 'kube con', matchType: 'Phrase', cpcBid: null }] })
    );
  });

  it("keeps each row's bid with its keyword after an earlier row is removed", () => {
    const component = create([]);
    component.stage('kubecon');
    component.stage('ebpf');
    component.setBid(1, '2.5');
    component.remove(0);
    component.setBid(0, '3');
    component.confirm();
    expect(addGoogle).toHaveBeenCalledWith(expect.objectContaining({ entries: [{ text: 'ebpf', matchType: 'Phrase', cpcBid: 3 }] }));
  });

  it('sends no ad group unless one is picked, even when the report shows only one, leaving the choice to campaign-service', () => {
    const component = create([{ id: '10', name: 'Event' }]);
    component.stage('ebpf');
    component.confirm();
    expect(addGoogle).toHaveBeenCalledWith(expect.not.objectContaining({ adGroupId: expect.anything() }));
  });

  it("holds the add while a pause or removal of one of the campaign's keywords runs", () => {
    const component = create([], true);
    component.stage('ebpf');
    expect(component.exposedHeldReason()).not.toBe('');
    expect(component.exposedCanAdd()).toBe(false);
  });
});
