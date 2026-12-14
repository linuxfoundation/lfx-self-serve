// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { EventsService } from '@app/shared/services/events.service';
import { ORG_SEARCH_ADD_COMPANY_EXISTS_MESSAGE, ORG_SEARCH_ADD_COMPANY_FAILED_MESSAGE } from '@lfx-one/shared/constants';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AddCompanyDialogComponent } from './add-company-dialog.component';

/** State only: the dialog's form and add flow, with no template to compile (`.claude/rules/unit-test-cost.md`). */
@Component({ selector: 'lfx-add-company-dialog-state', template: '' })
class AddCompanyDialogStateComponent extends AddCompanyDialogComponent {
  public get state() {
    return { form: this.form, canAdd: this.canAdd, error: this.error, saving: this.saving, add: () => this.onAdd(), cancel: () => this.onCancel() };
  }
}

const eventsService = { findOrganizationsByDomain: vi.fn(), createOrganization: vi.fn() };
const dialogRef = { close: vi.fn() };
const dialogConfig: { closable?: boolean } = {};

async function mount<T extends typeof AddCompanyDialogComponent>(component: T) {
  await TestBed.configureTestingModule({
    imports: [component],
    providers: [
      provideNoopAnimations(),
      { provide: EventsService, useValue: eventsService },
      { provide: DynamicDialogRef, useValue: dialogRef },
      { provide: DynamicDialogConfig, useValue: dialogConfig },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(component);
  fixture.detectChanges();
  return fixture;
}

async function mountState() {
  const fixture = await mount(AddCompanyDialogStateComponent);
  return (fixture.componentInstance as AddCompanyDialogStateComponent).state;
}

function fill(state: Awaited<ReturnType<typeof mountState>>, website: string, name: string): void {
  state.form.setValue({ website, name });
  state.form.markAsDirty();
}

describe('AddCompanyDialogComponent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    eventsService.findOrganizationsByDomain.mockReturnValue(of({ data: [] }));
    eventsService.createOrganization.mockReturnValue(of({ id: 'lf-new-company', name: 'Acme Motors Example' }));
  });

  describe('Add', () => {
    it('stays disabled until both fields are filled and the website is a valid URL', async () => {
      const state = await mountState();
      expect(state.canAdd()).toBe(false);

      fill(state, 'not a website', 'Acme Motors Example');
      expect(state.canAdd()).toBe(false);

      fill(state, 'https://www.acme-motors.example', '');
      expect(state.canAdd()).toBe(false);

      fill(state, 'https://www.acme-motors.example', '   ');
      expect(state.canAdd()).toBe(false);

      // The server trims the name before checking its length, so the dialog does too.
      fill(state, 'https://www.acme-motors.example', ' A ');
      expect(state.canAdd()).toBe(false);

      fill(state, 'https://www.acme-motors.example', 'Acme Motors Example');
      expect(state.canAdd()).toBe(true);
    });

    it.each([['acme-motors.example'], ['http://acme-motors.example/'], ['www.acme-motors.example/about'], ['corp.k8s.example'], ['blog.vendor-corp.example']])(
      'accepts the website %s',
      async (website) => {
        const state = await mountState();
        fill(state, website, 'Acme Motors Example');

        expect(state.form.controls.website.valid).toBe(true);
      }
    );
  });

  it('creates the company with its lowercase host and closes with it', async () => {
    const state = await mountState();
    fill(state, 'https://www.Acme-Motors.example/about', '  Acme Motors Example ');

    state.add();

    expect(eventsService.findOrganizationsByDomain).toHaveBeenCalledWith('acme-motors.example');
    expect(eventsService.createOrganization).toHaveBeenCalledWith({ name: 'Acme Motors Example', website: 'acme-motors.example' });
    expect(dialogRef.close).toHaveBeenCalledWith({ id: 'lf-new-company', name: 'Acme Motors Example' });
  });

  it('names the company that already has the domain, creates nothing, and waits for an edit', async () => {
    eventsService.findOrganizationsByDomain.mockReturnValue(of({ data: [{ id: 'org-1', name: 'Vendor Corp Example' }] }));
    const state = await mountState();
    fill(state, 'https://acme-motors.example', 'Acme Motors Example');

    state.add();

    expect(eventsService.createOrganization).not.toHaveBeenCalled();
    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(state.error()).toEqual({ kind: 'domain', domain: 'acme-motors.example', company: 'Vendor Corp Example' });
    expect(state.saving()).toBe(false);
    expect(state.canAdd()).toBe(false);
  });

  it.each([
    [409, { kind: 'exists' }],
    [500, { kind: 'failed' }],
    [403, { kind: 'failed' }],
  ])('keeps the dialog open when organization-service answers %i', async (status, error) => {
    eventsService.createOrganization.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
    const state = await mountState();
    fill(state, 'acme-motors.example', 'Acme Motors Example');

    state.add();

    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(state.error()).toEqual(error);
    // "Already exists" waits for an edit; any other failure may pass, so Add stays available to retry.
    expect(state.canAdd()).toBe(error.kind === 'failed');
  });

  it('shows the failure when the domain check itself fails', async () => {
    eventsService.findOrganizationsByDomain.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 502 })));
    const state = await mountState();
    fill(state, 'acme-motors.example', 'Acme Motors Example');

    state.add();

    expect(eventsService.createOrganization).not.toHaveBeenCalled();
    expect(state.error()).toEqual({ kind: 'failed' });
  });

  it('locks the dialog and the fields while Add is saving, and unlocks them on an answer', async () => {
    const created = new Subject<never>();
    eventsService.createOrganization.mockReturnValue(created);
    const state = await mountState();
    fill(state, 'acme-motors.example', 'Acme Motors Example');

    state.add();
    TestBed.tick();

    // Closing now could drop a company organization-service has already created.
    expect(dialogConfig.closable).toBe(false);
    expect(state.form.disabled).toBe(true);

    created.error(new HttpErrorResponse({ status: 500 }));
    TestBed.tick();

    expect(dialogConfig.closable).toBe(true);
    expect(state.form.enabled).toBe(true);
    expect(state.canAdd()).toBe(true);
  });

  it('closes with nothing on Cancel', async () => {
    const state = await mountState();

    state.cancel();

    expect(dialogRef.close).toHaveBeenCalledWith();
  });

  describe('messages', () => {
    /** Full render of the real dialog with an error set, for the DOM assertions. */
    async function renderWith(error: unknown): Promise<HTMLElement> {
      const fixture = await mount(AddCompanyDialogComponent);
      (fixture.componentInstance as unknown as { error: { set: (value: unknown) => void } }).error.set(error);
      fixture.detectChanges();
      return fixture.debugElement.query(By.css('[data-testid="add-company-error"]')).nativeElement as HTMLElement;
    }

    it('shows the domain message with the domain and company as text, never markup', async () => {
      const message = await renderWith({ kind: 'domain', domain: 'acme-motors.example', company: '<img src=x>' });

      expect(message.textContent?.replace(/\s+/g, ' ').trim()).toBe(
        'The domain acme-motors.example is already associated with <img src=x>. Please check that the website URL is accurate or go back and enter the correct company name.'
      );
      expect(message.querySelectorAll('b')).toHaveLength(2);
      expect(message.querySelector('img')).toBeNull();
      expect(message.getAttribute('role')).toBe('alert');
    });

    it.each([
      [{ kind: 'exists' }, ORG_SEARCH_ADD_COMPANY_EXISTS_MESSAGE],
      [{ kind: 'failed' }, ORG_SEARCH_ADD_COMPANY_FAILED_MESSAGE],
    ])('shows %j as its message', async (error, text) => {
      const message = await renderWith(error);

      expect(message.textContent?.trim()).toBe(text);
    });
  });
});
