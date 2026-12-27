// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CONFIRM_COMPANY_SNOOZE_MS, CONFIRM_COMPANY_STORAGE_PREFIX, PENDING_PROFILE_SAVE_KEY } from '@lfx-one/shared/constants';
import type { CombinedProfile, OrgLensEmployerAffiliation } from '@lfx-one/shared/interfaces';
import { httpsUrlValidator } from '@lfx-one/shared/validators';
import { OrganizationService } from '@services/organization.service';
import { ProfileSaveSyncService } from '@services/profile-save-sync.service';
import { ProfileSavedFieldsService } from '@services/profile-saved-fields.service';
import { UserService } from '@services/user.service';
import { MessageService } from 'primeng/api';
import { Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ConfirmCompanyCardComponent } from './confirm-company-card.component';

const KEY = `${CONFIRM_COMPANY_STORAGE_PREFIX}user-one`;
const PROFILE = { user: {}, profile: { given_name: 'Test', family_name: 'Person' } } as unknown as CombinedProfile;

/** The real component with no template, for payload and draft state (see `.claude/rules/unit-test-cost.md`). */
@Component({ selector: 'lfx-confirm-company-card', template: '' })
class ConfirmCompanyCardStateComponent extends ConfirmCompanyCardComponent {}

describe('ConfirmCompanyCardComponent (#7801)', () => {
  let fixture: ComponentFixture<ConfirmCompanyCardComponent>;
  const impersonating = signal(false);
  const getEmployerAffiliation = vi.fn<() => Observable<OrgLensEmployerAffiliation>>();
  const getCurrentUserProfile = vi.fn<() => Observable<CombinedProfile>>();
  const createWorkExperience = vi.fn<(body: unknown) => Observable<{ success: boolean }>>();
  const updateUserProfile = vi.fn<(body: unknown) => Observable<unknown>>();
  const add = vi.fn();
  const apply = vi.fn();
  const record = vi.fn();

  const q = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const card = (): HTMLElement | null => q('confirm-company-card');
  const component = (): ConfirmCompanyCardComponent => fixture.componentInstance;

  const render = async (type: typeof ConfirmCompanyCardComponent = ConfirmCompanyCardComponent): Promise<void> => {
    fixture = TestBed.createComponent(type);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const fill = (values: Record<string, unknown> = {}): void => {
    component()['form'].patchValue({
      organization: 'Vendor Corp',
      organizationId: 'cdp-vendor',
      jobTitle: 'Engineer',
      startMonth: '03',
      startYear: '2024',
      ...values,
    });
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    impersonating.set(false);
    getEmployerAffiliation.mockReturnValue(of({ employerName: null, membership: 'unresolved' }));
    getCurrentUserProfile.mockReturnValue(of(PROFILE));
    createWorkExperience.mockReturnValue(of({ success: true }));
    updateUserProfile.mockReturnValue(of({}));
    TestBed.configureTestingModule({
      providers: [
        {
          provide: UserService,
          useValue: {
            user: signal({ username: 'user-one' }),
            impersonating,
            getEmployerAffiliation,
            getCurrentUserProfile,
            createWorkExperience,
            updateUserProfile,
          },
        },
        { provide: OrganizationService, useValue: { searchOrganizations: () => of([]), registerSessionOrg: () => undefined } },
        { provide: MessageService, useValue: { add } },
        { provide: ProfileSaveSyncService, useValue: { apply } },
        { provide: ProfileSavedFieldsService, useValue: { record } },
      ],
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it('shows a signed-in user with no current employer the card, with their name filled in', async () => {
    await render();

    expect(card()?.textContent).toContain('Confirm your name and company');
    expect(component()['form'].getRawValue()).toMatchObject({ firstName: 'Test', lastName: 'Person' });
  });

  it('never shows it to someone who has a current employer', async () => {
    getEmployerAffiliation.mockReturnValue(of({ employerName: 'Vendor Corp', membership: 'unresolved' }));

    await render();

    expect(card()).toBeNull();
  });

  it('stays hidden while impersonating, without reading anything', async () => {
    impersonating.set(true);

    await render();

    expect(card()).toBeNull();
    expect(getEmployerAffiliation).not.toHaveBeenCalled();
  });

  it('stays hidden when the employer cannot be read', async () => {
    getEmployerAffiliation.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 504 })));

    await render();

    expect(card()).toBeNull();
  });

  it('"Not now" hides it for 30 days', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_000);
    await render();

    q('confirm-company-not-now')?.querySelector('button')?.click();
    fixture.detectChanges();

    expect(card()).toBeNull();
    expect(JSON.parse(localStorage.getItem(KEY) ?? '{}')).toEqual({ until: 1_000 + CONFIRM_COMPANY_SNOOZE_MS });
  });

  it('"Don\'t ask again" hides it for good and reads nothing next time', async () => {
    await render();

    q('confirm-company-never')?.querySelector('button')?.click();
    fixture.detectChanges();
    expect(card()).toBeNull();

    getEmployerAffiliation.mockClear();
    await render();

    expect(card()).toBeNull();
    expect(getEmployerAffiliation).not.toHaveBeenCalled();
  });

  it('still works when browser storage throws', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    await render();

    q('confirm-company-not-now')?.querySelector('button')?.click();
    fixture.detectChanges();

    expect(card()).toBeNull();
  });

  it('gives every control a keyboard-reachable button or a label', async () => {
    await render();

    for (const id of ['confirm-company-first-name', 'confirm-company-last-name', 'confirm-company-name', 'confirm-company-job-title']) {
      expect(card()?.querySelector(`label[for="${id}"]`), id).not.toBeNull();
      expect(card()?.querySelector(`input#${id}`), id).not.toBeNull();
    }
    for (const testId of ['confirm-company-save', 'confirm-company-not-now', 'confirm-company-never']) {
      expect(q(testId)?.querySelector('button'), testId).not.toBeNull();
    }
  });

  it('labels each text field, so a click or a screen reader reaches its input', async () => {
    await render();

    for (const id of ['confirm-company-first-name', 'confirm-company-last-name', 'confirm-company-job-title']) {
      expect(card()?.querySelector<HTMLInputElement>(`input#${id}`)?.labels?.length, id).toBe(1);
      expect(card()?.querySelectorAll(`#${id}`).length, id).toBe(1);
    }
  });

  it('does not save while the typed website is invalid, and drops that check for "no company"', async () => {
    await render();
    fill({ domain: 'acme' });
    component()['form'].controls.domain.setValidators(httpsUrlValidator());
    component()['form'].controls.domain.updateValueAndValidity();

    expect(component()['canSave']()).toBe(false);

    component()['form'].patchValue({ individual: true });
    component()['form'].patchValue({ individual: false });
    fill();

    expect(component()['canSave']()).toBe(true);
  });

  describe('saving', () => {
    const renderState = () => render(ConfirmCompanyCardStateComponent);

    it('saves the company as a current job in work history, then goes away', async () => {
      await renderState();
      fill();

      component()['save']();
      fixture.detectChanges();

      expect(createWorkExperience).toHaveBeenCalledWith({
        organizationId: 'cdp-vendor',
        jobTitle: 'Engineer',
        source: 'lfxOne',
        startDate: '2024-03-01',
        endDate: null,
      });
      expect(updateUserProfile).not.toHaveBeenCalled();
      expect(component()['visible']()).toBe(false);
    });

    it('saves a changed name through the profile save', async () => {
      await renderState();
      fill({ firstName: ' Changed ' });

      component()['save']();

      expect(updateUserProfile).toHaveBeenCalledWith({ user_metadata: { given_name: 'Changed', family_name: 'Person' } });
      expect(apply).toHaveBeenCalledWith({ given_name: 'Changed', family_name: 'Person' }, PROFILE.user);
      expect(record).toHaveBeenCalledWith({ given_name: 'Changed', family_name: 'Person' });
    });

    it('keeps the name for after authorization when the profile save asks for it', async () => {
      updateUserProfile.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 403, error: { error: 'management_token_required', authorize_url: '#authorize' } }))
      );
      await renderState();
      fill({ firstName: 'Changed' });

      component()['save']();

      expect(JSON.parse(sessionStorage.getItem(PENDING_PROFILE_SAVE_KEY) ?? '{}').userMetadata).toEqual({ given_name: 'Changed', family_name: 'Person' });
      expect(window.location.hash).toBe('#authorize');
    });

    it('stays open, with an error, when the work history save fails', async () => {
      createWorkExperience.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 502 })));
      await renderState();
      fill();

      component()['save']();
      fixture.detectChanges();

      expect(component()['visible']()).toBe(true);
      expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
    });

    it('writes no work history for "Individual / no company", and does not ask again', async () => {
      await renderState();
      component()['form'].patchValue({ individual: true });
      fixture.detectChanges();

      component()['save']();
      fixture.detectChanges();

      expect(createWorkExperience).not.toHaveBeenCalled();
      expect(JSON.parse(localStorage.getItem(KEY) ?? '{}')).toEqual({ never: true });
      expect(component()['visible']()).toBe(false);
    });

    it('does not offer Save again once the job is saved and only the name awaits authorization', async () => {
      updateUserProfile.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 403, error: { error: 'management_token_required', authorize_url: '#authorize' } }))
      );
      await renderState();
      fill({ firstName: 'Changed' });

      component()['save']();

      expect(component()['visible']()).toBe(false);
    });

    it('does not dismiss "no company" before the name is saved', async () => {
      updateUserProfile.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 403, error: { error: 'management_token_required', authorize_url: '#authorize' } }))
      );
      await renderState();
      component()['form'].patchValue({ individual: true, firstName: 'Changed' });

      component()['save']();

      expect(localStorage.getItem(KEY)).toBeNull();
      expect(component()['visible']()).toBe(true);
    });

    it('finishes the name save when the card is destroyed mid-save', async () => {
      const jobSaved = new Subject<{ success: boolean }>();
      createWorkExperience.mockReturnValue(jobSaved);
      await renderState();
      fill({ firstName: 'Changed' });

      component()['save']();
      fixture.destroy();
      jobSaved.next({ success: true });
      jobSaved.complete();

      expect(updateUserProfile).toHaveBeenCalled();
    });
  });
});
