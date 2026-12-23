// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal, type WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { SelectComponent } from '@components/select/select.component';
import {
  ORG_SCOPE_ALL_TOOLTIP,
  ORG_SCOPE_CODE_ONLY_NOTE,
  ORG_SCOPE_ROLL_UP_ALL_TOOLTIP,
  ORG_SCOPE_ROLL_UP_INSIGHTS_TOOLTIP,
  ORG_SCOPE_ROLL_UP_UNAVAILABLE_NOTE,
  ORG_SCOPE_UNAVAILABLE_NOTE,
} from '@lfx-one/shared/constants';
import type { OrgLensOrgScope, OrgScopeFilter } from '@lfx-one/shared/interfaces';
import { OrgLensOrgScopeService } from '@services/org-lens-org-scope.service';
import { Tooltip } from 'primeng/tooltip';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { OrgScopeSelectComponent } from './org-scope-select.component';

const SCOPE: OrgLensOrgScope = {
  accountId: 'acc-1',
  hasInsightsOrg: true,
  insightsOrgId: 'insights-1',
  insightsOrgName: 'Example Org',
  relatedOrgCount: 4,
};

describe('OrgScopeSelectComponent', () => {
  let fixture: ComponentFixture<OrgScopeSelectComponent>;
  let current: WritableSignal<OrgLensOrgScope | null>;
  let retryFailedRead: Mock<() => void>;
  let form: FormGroup<{ orgScope: FormControl<OrgScopeFilter> }>;

  const select = (): SelectComponent => fixture.debugElement.query(By.directive(SelectComponent)).componentInstance;
  const el = (): HTMLElement => fixture.nativeElement;

  async function mount({
    info = SCOPE as OrgLensOrgScope | null,
    note = null as string | null,
    scope = undefined as OrgLensOrgScope | null | undefined,
    rollUp = false,
  } = {}): Promise<void> {
    current.set(info);
    await TestBed.configureTestingModule({
      imports: [OrgScopeSelectComponent],
      providers: [{ provide: OrgLensOrgScopeService, useValue: { current, retryFailedRead } }],
    }).compileComponents();
    fixture = TestBed.createComponent(OrgScopeSelectComponent);
    fixture.componentRef.setInput('form', form);
    fixture.componentRef.setInput('dataTest', 'page-org-scope');
    fixture.componentRef.setInput('note', note);
    if (scope !== undefined) fixture.componentRef.setInput('scope', scope);
    fixture.componentRef.setInput('rollUp', rollUp);
    await fixture.whenStable();
  }

  beforeEach(() => {
    current = signal<OrgLensOrgScope | null>(null);
    retryFailedRead = vi.fn();
    form = new FormGroup({ orgScope: new FormControl<OrgScopeFilter>('insights', { nonNullable: true }) });
  });

  it("binds the page's control, offering the Insights organization and All related organizations with the count", async () => {
    await mount();

    expect(select().form()).toBe(form);
    expect(select().control()).toBe('orgScope');
    expect(select().options()).toEqual([
      { label: 'Insights company', value: 'insights' },
      { label: 'All related companies (4)', value: 'all' },
    ]);
  });

  it('leaves the count off All related organizations while the account scope is unknown', async () => {
    await mount({ info: null });

    expect(
      select()
        .options()
        .map((option: { label: string }) => option.label)
    ).toEqual(['Insights company', 'All related companies']);
  });

  it('names the Insights organization in the tooltip under insights, and says every related organization under all', async () => {
    await mount();

    expect(select().tooltip()).toContain('Counts only Example Org');

    form.controls.orgScope.setValue('all');
    await fixture.whenStable();

    expect(select().tooltip()).toBe(ORG_SCOPE_ALL_TOOLTIP);
  });

  it('appends the page note to the tooltip', async () => {
    await mount({ note: ORG_SCOPE_CODE_ONLY_NOTE });

    expect(select().tooltip()).toMatch(new RegExp(`${ORG_SCOPE_CODE_ONLY_NOTE.replace('.', '\\.')}$`));
    expect(select().tooltip()).toContain('Counts only Example Org');
  });

  it('shows a disabled All related organizations with the note on a focusable info button, no text under it, leaving the page control alone', async () => {
    await mount({ info: { ...SCOPE, hasInsightsOrg: false, insightsOrgId: null, insightsOrgName: null } });

    expect(select().form()).not.toBe(form);
    expect(select().form().get('orgScope')?.value).toBe('all');
    expect(select().form().get('orgScope')?.disabled).toBe(true);
    expect(select().tooltip()).toBe(ORG_SCOPE_ALL_TOOLTIP);
    // The select keeps the enabled one's size; only its chevron, which opens nothing, gives way to the button.
    expect(select().styleClass()).toBe('w-full [&_.p-select-dropdown]:invisible');
    const info = fixture.debugElement.query(By.css('[data-testid="page-org-scope-unavailable"]'));
    expect(info.nativeElement.tagName).toBe('BUTTON');
    expect(info.nativeElement.getAttribute('type')).toBe('button');
    expect(info.nativeElement.getAttribute('aria-label')).toBe(ORG_SCOPE_UNAVAILABLE_NOTE);
    expect(info.nativeElement.tabIndex).toBe(0);
    expect(info.nativeElement.querySelector('i.fa-light.fa-circle-info')?.getAttribute('aria-hidden')).toBe('true');
    const tooltip = info.injector.get(Tooltip);
    expect(tooltip.content).toBe(ORG_SCOPE_UNAVAILABLE_NOTE);
    expect(tooltip.tooltipEvent).toBe('both');
    expect(el().textContent).not.toContain(ORG_SCOPE_UNAVAILABLE_NOTE);
    expect(el().querySelector('p')).toBeNull();
    expect(form.controls.orgScope.value).toBe('insights');
    expect(form.controls.orgScope.enabled).toBe(true);
  });

  it('shows no info button and keeps the chevron while the account has an Insights organization', async () => {
    await mount();

    expect(el().querySelector('[data-testid="page-org-scope-unavailable"]')).toBeNull();
    expect(select().styleClass()).toBe('w-full');
  });

  describe('a family roll-up (#6368)', () => {
    const FAMILY: OrgLensOrgScope = { accountId: 'family-1', hasInsightsOrg: true, insightsOrgId: null, insightsOrgName: null, relatedOrgCount: 9 };

    it("follows the page's scope instead of the selected account's, and speaks of each company in the tooltip", async () => {
      await mount({ info: null, scope: FAMILY, rollUp: true, note: 'Beta has no LFX Insights page, so it counts all its related companies.' });

      expect(select().options()[1].label).toBe('All related companies (9)');
      expect(select().tooltip()).toBe(`${ORG_SCOPE_ROLL_UP_INSIGHTS_TOOLTIP} Beta has no LFX Insights page, so it counts all its related companies.`);

      form.controls.orgScope.setValue('all');
      await fixture.whenStable();

      expect(select().tooltip()).toBe(`${ORG_SCOPE_ROLL_UP_ALL_TOOLTIP} Beta has no LFX Insights page, so it counts all its related companies.`);
    });

    it('says none of the companies has an LFX Insights page when the family has none', async () => {
      await mount({ scope: { ...FAMILY, hasInsightsOrg: false }, rollUp: true });

      const info = fixture.debugElement.query(By.css('[data-testid="page-org-scope-unavailable"]'));
      expect(info.nativeElement.getAttribute('aria-label')).toBe(ORG_SCOPE_ROLL_UP_UNAVAILABLE_NOTE);
      expect(select().tooltip()).toBe(ORG_SCOPE_ROLL_UP_ALL_TOOLTIP);
    });

    it("leaves the options unnamed while the page's scope is still loading, even with the selected account's known", async () => {
      await mount({ scope: null, rollUp: true });

      expect(select().options()[1].label).toBe('All related companies');
    });
  });

  it('asks the scope service to retry a failed metadata read when it is created', async () => {
    await mount({ info: null });

    expect(retryFailedRead).toHaveBeenCalledTimes(1);
  });
});
