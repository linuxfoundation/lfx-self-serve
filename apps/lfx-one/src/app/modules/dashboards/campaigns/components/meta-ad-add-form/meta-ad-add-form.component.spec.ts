// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import type { MetaAdAddContent, MetaAdDisplayRow } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MetaAdAddFormComponent } from './meta-ad-add-form.component';

const IMAGE = '0b7f6a7e-2c43-4a8e-9a3e-5c1d7f9b2e11';

// Wiring only: every rule and the content sent are table-tested in campaign-meta-ad-add-form.utils.spec.ts.
describe('MetaAdAddFormComponent (#7960)', () => {
  let fixture: ComponentFixture<MetaAdAddFormComponent>;
  let sent: MetaAdAddContent[];
  const listCreativeAssets = vi.fn();

  const el = (testId: string): HTMLElement | null => (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`);
  const press = (testId: string): void => {
    (el(testId)?.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
  };
  const fill = (value: Parameters<MetaAdAddFormComponent['form']['patchValue']>[0]): void => {
    fixture.componentInstance['form'].patchValue(value);
    fixture.detectChanges();
  };

  beforeEach(() => {
    listCreativeAssets.mockReset().mockReturnValue(of({ assets: [{ id: IMAGE, mimeType: 'image/png' }], videos: [] }));
    TestBed.configureTestingModule({
      imports: [MetaAdAddFormComponent],
      providers: [provideNoopAnimations(), { provide: CampaignService, useValue: { listCreativeAssets } }],
    });
    fixture = TestBed.createComponent(MetaAdAddFormComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
    fixture.componentRef.setInput('adSetId', '12');
    fixture.componentRef.setInput('adSetName', 'Set A');
    fixture.componentRef.setInput('ads', [{ id: '1', name: 'Ad one', listed: true, status: 'ACTIVE' }] as MetaAdDisplayRow[]);
    sent = [];
    fixture.componentInstance.submitted.subscribe((ad) => sent.push(ad));
    fixture.detectChanges();
  });

  it('shows the refusals after Review, and sends a valid ad only once it is confirmed', () => {
    expect(el('meta-ad-add-error-headline')).toBeNull();
    press('meta-ad-add-review');
    expect(el('meta-ad-add-error-headline')).not.toBeNull();
    expect(el('meta-ad-add-confirm')).toBeNull();

    fill({ primaryText: 'Join us', headline: 'Open source summit', activate: true, replacesAdId: '1' });
    expect(el('meta-ad-add-replaces')).not.toBeNull();
    press('meta-ad-add-review');
    expect(el('meta-ad-add-confirm')?.textContent).toContain('Ad one is paused');
    expect(sent).toEqual([]);
    expect(document.activeElement?.textContent).toContain('Ad one is paused');

    press('meta-ad-add-submit');
    expect(sent).toEqual([{ primaryText: 'Join us', headline: 'Open source summit', activate: true, adSetId: '12', replacesAdId: '1' }]);
  });

  it("reads the brief's stored files only when one is wanted, and sends the one chosen", () => {
    expect(listCreativeAssets).not.toHaveBeenCalled();
    fill({ primaryText: 'Join us', headline: 'Open source summit', media: 'image' });
    expect(listCreativeAssets).toHaveBeenCalledExactlyOnceWith('tlf', 'b-1');

    fill({ imageAssetId: IMAGE });
    press('meta-ad-add-review');
    press('meta-ad-add-submit');
    expect(sent).toEqual([{ primaryText: 'Join us', headline: 'Open source summit', imageAssetId: IMAGE, activate: false, adSetId: '12' }]);
  });
});
