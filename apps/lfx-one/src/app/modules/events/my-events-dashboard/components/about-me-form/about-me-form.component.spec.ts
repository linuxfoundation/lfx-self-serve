// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, signal, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { EventsService } from '@app/shared/services/events.service';
import { SelectComponent } from '@components/select/select.component';
import { UserService } from '@app/shared/services/user.service';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { AboutMeFormComponent } from './about-me-form.component';

/** Validators and resets only: no DOM, so the template isn't compiled for these tests. */
@Component({ selector: 'lfx-about-me-form-state-only', template: '' })
class StateOnlyAboutMeFormComponent extends AboutMeFormComponent {}

interface EventInputs {
  eventId?: string;
  isCncfEvent?: boolean;
  isPytorchEvent?: boolean;
}

async function mount<T extends AboutMeFormComponent>(component: Type<T>, inputs: EventInputs = {}): Promise<ComponentFixture<T>> {
  await TestBed.configureTestingModule({
    imports: [component],
    providers: [
      provideNoopAnimations(),
      { provide: UserService, useValue: { user: signal(null) } },
      { provide: EventsService, useValue: { searchOrganizations: vi.fn(() => of({ data: [] })) } },
      { provide: MessageService, useValue: { add: vi.fn() } },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(component);
  setInputs(fixture, { eventId: 'evt-1', ...inputs });
  return fixture;
}

function setInputs(fixture: ComponentFixture<AboutMeFormComponent>, inputs: EventInputs): void {
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  fixture.detectChanges();
}

function testIds(fixture: ComponentFixture<AboutMeFormComponent>): string[] {
  return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid]')).map((el) => el.getAttribute('data-testid') ?? '');
}

const CNCF_ONLY_IDS = [
  'about-me-scholarship-reason',
  'about-me-received-travel-funding-last-12-months',
  'about-me-is-active-kubernetes-maintainer',
  'about-me-is-cncf-ambassador',
  'about-me-is-active-cncf-project-maintainer',
  'about-me-contributed-cncf-projects-list',
  'about-me-travel-from-country-visa-note',
];
const NON_CNCF_IDS = ['about-me-open-source-involvement', 'about-me-attending-for-company'];
const PYTORCH_ID = 'about-me-is-active-pytorch-contributor-or-maintainer';

describe('AboutMeFormComponent (state)', () => {
  it("defaults the funding answer to 'no_funding'", async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent);

    expect(form.form.controls.canReceiveFunds.value).toBe('no_funding');
  });

  it('requires the CNCF questions only for a CNCF event, and drops the generic ones it hides', async () => {
    const fixture = await mount(StateOnlyAboutMeFormComponent, { isCncfEvent: true });
    const controls = fixture.componentInstance.form.controls;

    for (const control of [
      controls.scholarshipReason,
      controls.receivedTravelFundingLast12Months,
      controls.isActiveKubernetesMaintainer,
      controls.isCncfAmbassador,
      controls.isActiveCncfProjectMaintainer,
    ]) {
      expect(control.hasError('required')).toBe(true);
    }
    expect(controls.openSourceInvolvement.valid).toBe(true);
    expect(controls.attendingForCompany.valid).toBe(true);
    expect(controls.isActivePytorchContributorOrMaintainer.valid).toBe(true);

    setInputs(fixture, { isCncfEvent: false });

    expect(controls.scholarshipReason.valid).toBe(true);
    expect(controls.isCncfAmbassador.valid).toBe(true);
    expect(controls.openSourceInvolvement.hasError('required')).toBe(true);
    expect(controls.attendingForCompany.hasError('required')).toBe(true);
  });

  it('rejects a whitespace-only answer, which the server would reject', async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent, { isCncfEvent: true });

    form.form.controls.scholarshipReason.setValue('   ');

    expect(form.form.controls.scholarshipReason.valid).toBe(false);
  });

  it('enforces the CNCF length limits', async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent, { isCncfEvent: true });

    form.form.controls.scholarshipReason.setValue('a'.repeat(751));
    form.form.controls.contributedCncfProjectsList.setValue('a'.repeat(1001));

    expect(form.form.controls.scholarshipReason.hasError('maxlength')).toBe(true);
    expect(form.form.controls.contributedCncfProjectsList.hasError('maxlength')).toBe(true);
  });

  it('requires the PyTorch question only for a PyTorch event', async () => {
    const fixture = await mount(StateOnlyAboutMeFormComponent, { isPytorchEvent: true });
    const control = fixture.componentInstance.form.controls.isActivePytorchContributorOrMaintainer;

    expect(control.hasError('required')).toBe(true);

    setInputs(fixture, { isPytorchEvent: false });

    expect(control.valid).toBe(true);
  });

  it('resets the project answers and the funding answer when the event changes', async () => {
    const fixture = await mount(StateOnlyAboutMeFormComponent, { isCncfEvent: true });
    const form = fixture.componentInstance.form;
    form.patchValue({
      canReceiveFunds: 'yes',
      companyPayDescription: 'Hotel only',
      scholarshipReason: 'Reason',
      isCncfAmbassador: 'yes',
      contributedCncfProjectsList: 'Example Project',
      openSourceInvolvement: 'Kept',
    });

    setInputs(fixture, { eventId: 'evt-2', isCncfEvent: false });

    expect(form.getRawValue()).toMatchObject({
      canReceiveFunds: 'no_funding',
      companyPayDescription: '',
      scholarshipReason: '',
      isCncfAmbassador: '',
      contributedCncfProjectsList: '',
      openSourceInvolvement: 'Kept',
    });
  });
});

describe('AboutMeFormComponent (render)', () => {
  it('shows the CNCF questions and hides the generic ones it replaces', async () => {
    const ids = testIds(await mount(AboutMeFormComponent, { isCncfEvent: true }));

    expect(ids).toEqual(expect.arrayContaining(CNCF_ONLY_IDS));
    for (const id of [...NON_CNCF_IDS, PYTORCH_ID]) expect(ids).not.toContain(id);
  });

  it('shows the PyTorch question alongside the generic ones', async () => {
    const ids = testIds(await mount(AboutMeFormComponent, { isPytorchEvent: true }));

    expect(ids).toEqual(expect.arrayContaining([...NON_CNCF_IDS, PYTORCH_ID]));
    for (const id of CNCF_ONLY_IDS) expect(ids).not.toContain(id);
  });

  it('shows no project-specific question for any other event', async () => {
    const ids = testIds(await mount(AboutMeFormComponent));

    expect(ids).toEqual(expect.arrayContaining(NON_CNCF_IDS));
    for (const id of [...CNCF_ONLY_IDS, PYTORCH_ID]) expect(ids).not.toContain(id);
  });

  it('keeps one company field across event types and changes only its label', async () => {
    const fixture = await mount(AboutMeFormComponent);
    const companyField = () => fixture.debugElement.query((el) => el.name === 'lfx-org-search-field');
    const before = companyField().componentInstance;

    setInputs(fixture, { eventId: 'evt-cncf', isCncfEvent: true });

    expect(companyField().componentInstance).toBe(before);
    expect((companyField().nativeElement as HTMLElement).querySelector('label')?.textContent).toContain('Student / Independent');
  });

  it('links the new questions to their labels for screen readers', async () => {
    const fixture = await mount(AboutMeFormComponent, { isCncfEvent: true });
    const root = fixture.nativeElement as HTMLElement;

    const reason = root.querySelector('[data-testid="about-me-scholarship-reason"] textarea');
    expect(reason?.id).toBe('about-me-scholarship-reason-input');
    expect(root.querySelector('label[for="about-me-scholarship-reason-input"]')).not.toBeNull();
    expect(root.querySelector('#about-me-is-cncf-ambassador-label')?.textContent).toContain('Are you a CNCF Ambassador?');
    expect(root.querySelector('#org-search-company-input')).not.toBeNull();
    expect(root.querySelector('label[for="org-search-company-input"]')?.textContent).toContain('Student / Independent');
    expect(root.querySelector('[data-testid="about-me-is-cncf-ambassador"] [aria-labelledby="about-me-is-cncf-ambassador-label"]')).not.toBeNull();
  });

  it('keeps the financial-need answers out of Session Replay', async () => {
    const fixture = await mount(AboutMeFormComponent, { isCncfEvent: true });
    fixture.componentInstance.form.controls.canReceiveFunds.setValue('partial_assistance');
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    // Free text is masked; the funding selects are hidden, because mask keeps text length and aria-selected.
    for (const [id, level] of [
      ['about-me-company-pay-description', 'mask'],
      ['about-me-scholarship-reason', 'mask'],
      ['about-me-can-receive-funds', 'hidden'],
      ['about-me-received-travel-funding-last-12-months', 'hidden'],
    ]) {
      const host = root.querySelector(`[data-testid="${id}"]`);
      expect(host?.getAttribute('data-dd-privacy'), id).toBe(level);
      expect(host?.getAttribute('data-dd-action-name'), id).toBeTruthy();
    }
    // The dropdown panels render in <body>, outside the hidden hosts, so they carry Datadog's hidden class themselves.
    for (const id of ['about-me-can-receive-funds', 'about-me-received-travel-funding-last-12-months']) {
      const select = fixture.debugElement.query((el) => el.attributes['data-testid'] === id).componentInstance as SelectComponent;
      expect(select.panelStyleClass(), id).toBe('dd-privacy-hidden');
      expect(select.optionActionName(), id).toBeTruthy();
    }
  });

  it('asks for the partial funding description only for Partial Assistance', async () => {
    const fixture = await mount(AboutMeFormComponent);
    expect(testIds(fixture)).not.toContain('about-me-company-pay-description');

    fixture.componentInstance.form.controls.canReceiveFunds.setValue('partial_assistance');
    fixture.detectChanges();
    expect(testIds(fixture)).toContain('about-me-company-pay-description');

    fixture.componentInstance.form.controls.canReceiveFunds.setValue('no_funding');
    fixture.detectChanges();
    expect(testIds(fixture)).not.toContain('about-me-company-pay-description');
  });
});
