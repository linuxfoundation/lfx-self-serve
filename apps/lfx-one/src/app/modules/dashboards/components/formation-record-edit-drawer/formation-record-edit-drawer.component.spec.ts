// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { FORMATION_TEAM_REQUIRED_CODE, IMPERSONATION_READ_ONLY_ERROR_CODE, INVALID_FORMATION_SOURCE_CODE } from '@lfx-one/shared/constants';
import type { FormationSourcesResponse, Project, UpdateFormationRecordRequest, UpdateFormationSourcesRequest } from '@lfx-one/shared/interfaces';
import { FormationService } from '@services/formation.service';
import { ProjectService } from '@services/project.service';
import { SearchService } from '@services/search.service';
import { UserService } from '@services/user.service';
import { MessageService } from 'primeng/api';
import { signal } from '@angular/core';
import { FormGroup } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { UserSearchComponent } from '@components/user-search/user-search.component';
import { map, NEVER, Observable, of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { FormationLeadFieldComponent } from '../formation-lead-field/formation-lead-field.component';
import { FormationRecordEditDrawerComponent } from './formation-record-edit-drawer.component';

function stored(overrides: Partial<Project> = {}): Project {
  return {
    uid: 'proj-1',
    slug: 'cascade-data',
    name: 'Cascade Data',
    description: 'Synthetic',
    stage: 'Formation - Engaged',
    legal_entity_type: 'Series LLC',
    legal_entity_name: 'Cascade Data LLC',
    formation_date: '2026-01-15',
    ...overrides,
  } as Project;
}

/** The drawer keeps its form state in protected signals; tests drive them the way the bound uikit controls do. */
interface DrawerState {
  stage: { (): string | null; set(value: string | null): void };
  stageOptions(): { value: string; label: string; disabled: boolean }[];
  legalEntityType: { set(value: string | null): void };
  legalEntityName: { set(value: string): void };
  dissolutionDate: { set(value: string): void };
  formationCommitteeUid: { set(value: string): void };
  formationMailingListUid: { set(value: string): void };
  onSave(): void;
  onBack(): void;
  onReloadSources(): void;
}

describe('FormationRecordEditDrawerComponent', () => {
  let fixture: ComponentFixture<FormationRecordEditDrawerComponent>;
  const state = (): DrawerState => fixture.componentInstance as unknown as DrawerState;
  const query = (selector: string): Element | null => fixture.nativeElement.querySelector(selector);

  const EMPTY_SOURCES: FormationSourcesResponse = {
    formation_committee_uid: null,
    formation_mailing_list_uid: null,
    formation_lead: null,
    committees: [],
    mailing_lists: [],
  };
  const SOURCES: FormationSourcesResponse = {
    formation_committee_uid: 'committee-1',
    formation_mailing_list_uid: null,
    formation_lead: null,
    committees: [
      { uid: 'committee-1', name: 'Formation Committee' },
      { uid: 'committee-2', name: 'Technical Committee' },
    ],
    mailing_lists: [{ uid: 'list-1', name: 'Formation List' }],
  };

  async function render(
    options: {
      project?: Project;
      update?: ReturnType<typeof vi.fn>;
      load?: ReturnType<typeof vi.fn>;
      sources?: FormationSourcesResponse;
      loadSources?: ReturnType<typeof vi.fn>;
      updateSources?: ReturnType<typeof vi.fn>;
      impersonating?: boolean;
    } = {}
  ) {
    TestBed.resetTestingModule();
    const getFormationSources = options.loadSources ?? vi.fn(() => of(options.sources ?? EMPTY_SOURCES));
    const updateFormationSources = options.updateSources ?? vi.fn(() => of({ formation_committee_uid: null, formation_mailing_list_uid: null }));
    const sendSources = updateFormationSources as unknown as (changes: UpdateFormationSourcesRequest) => Observable<unknown>;
    const getProjectRecord = options.load ?? vi.fn(() => of(options.project ?? stored()));
    const updateFormationRecord = options.update ?? vi.fn(() => of(stored()));
    const send = updateFormationRecord as unknown as (uid: string, changes: UpdateFormationRecordRequest) => Observable<Project>;
    const add = vi.fn();
    const close = vi.fn();

    await TestBed.configureTestingModule({
      imports: [FormationRecordEditDrawerComponent],
      providers: [
        provideNoopAnimations(),
        {
          provide: DIALOG_DATA,
          useValue: {
            projectUid: 'proj-1',
            // The card owns the write; the drawer only gets the outcome stream.
            save: (changes: UpdateFormationRecordRequest) => send('proj-1', changes).pipe(map(() => undefined)),
            saveSources: (changes: UpdateFormationSourcesRequest) => sendSources(changes).pipe(map(() => undefined)),
          },
        },
        { provide: DialogRef, useValue: { close, id: 'dialog-1' } },
        { provide: MessageService, useValue: { add } },
        { provide: ProjectService, useValue: { getProjectRecord, updateFormationRecord } },
        { provide: FormationService, useValue: { getFormationSources } },
        { provide: SearchService, useValue: { searchUsers: () => of([]) } },
        { provide: UserService, useValue: { impersonating: signal(options.impersonating ?? false) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(FormationRecordEditDrawerComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    return { updateFormationRecord, getProjectRecord, add, close, getFormationSources, updateFormationSources };
  }

  async function save(): Promise<void> {
    state().onSave();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('says editing is unavailable, disables Save and writes nothing while impersonating', async () => {
    const { updateFormationRecord, updateFormationSources, add } = await render({ impersonating: true, sources: SOURCES });
    state().stage.set('Formation - Exploratory');
    state().formationCommitteeUid.set('committee-2');

    await save();

    expect(query('[data-testid="formation-record-edit-impersonating"]')?.textContent).toContain('Editing is not available while viewing as someone else');
    expect(query('[data-testid="formation-record-save"] button')?.hasAttribute('disabled')).toBe(true);
    expect(updateFormationRecord).not.toHaveBeenCalled();
    expect(updateFormationSources).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
  });

  it('shows no impersonation note and keeps Save enabled otherwise', async () => {
    await render();

    expect(query('[data-testid="formation-record-edit-impersonating"]')).toBeNull();
    expect(query('[data-testid="formation-record-save"] button')?.hasAttribute('disabled')).toBe(false);
  });

  it('labels the stage field "Formation Stage" and titles the drawer to match', async () => {
    await render();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Edit formation details');
    expect(query('[data-testid="formation-record-stage"]')?.textContent ?? text).toContain('Formation Stage');
  });

  it('reads the record once when the drawer opens and fills the form', async () => {
    const { getProjectRecord } = await render();

    expect(getProjectRecord).toHaveBeenCalledTimes(1);
    expect(getProjectRecord).toHaveBeenCalledWith('proj-1');
    expect(state().stage()).toBe('Formation - Engaged');
    expect(query('[data-testid="formation-record-edit-loading"]')).toBeNull();
  });

  // #5619: the formation team calls a v2 `Prospect` "Draft"; the stored value never changes.
  it('shows a stored Prospect stage as Draft while keeping its value', async () => {
    await render({ project: stored({ stage: 'Prospect' }) });

    expect(state().stage()).toBe('Prospect');
    expect(state().stageOptions()[0]).toEqual({ value: 'Prospect', label: 'Draft', disabled: true });
    expect(
      state()
        .stageOptions()
        .slice(1)
        .every((option) => option.label === option.value)
    ).toBe(true);
  });

  it('sends only the fields that changed', async () => {
    const { updateFormationRecord } = await render();
    state().legalEntityName.set('Cascade Data Inc.');

    await save();

    expect(updateFormationRecord).toHaveBeenCalledWith('proj-1', { legal_entity_name: 'Cascade Data Inc.' });
  });

  it('does not send an untouched name whose stored value has surrounding whitespace', async () => {
    const { updateFormationRecord } = await render({ project: stored({ legal_entity_name: '  Cascade Data LLC ' }) });
    state().stage.set('Formation - On Hold');

    await save();

    expect(updateFormationRecord).toHaveBeenCalledWith('proj-1', { stage: 'Formation - On Hold' });
  });

  it('does not call the API when nothing changed, even if the stored values have stray whitespace', async () => {
    const { updateFormationRecord, add } = await render({ project: stored({ legal_entity_name: '  Cascade Data LLC ' }) });

    await save();

    expect(updateFormationRecord).not.toHaveBeenCalled();
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ summary: 'Nothing to save' }));
  });

  it('does not resend a stored dissolution date when only the stage changes to Archived', async () => {
    const { updateFormationRecord } = await render({ project: stored({ entity_dissolution_date: '2026-09-30' }) });
    state().stage.set('Archived');

    await save(); // Archived asks for confirmation first
    await save();

    expect(updateFormationRecord).toHaveBeenCalledWith('proj-1', { stage: 'Archived' });
  });

  it('shows the dissolution date field only for Archived and blocks Archived when none is set', async () => {
    const { updateFormationRecord } = await render();
    expect(query('[data-testid="formation-record-dissolution-date"]')).toBeNull();

    state().stage.set('Archived');
    fixture.detectChanges();
    expect(query('[data-testid="formation-record-dissolution-date"]')).not.toBeNull();

    await save();

    expect(fixture.nativeElement.textContent).toContain('Archiving needs a dissolution date.');
    expect(updateFormationRecord).not.toHaveBeenCalled();
  });

  it('sends a newly entered dissolution date with Archived', async () => {
    const { updateFormationRecord } = await render();
    state().stage.set('Archived');
    state().dissolutionDate.set('2026-10-31');

    await save();
    await save();

    expect(updateFormationRecord).toHaveBeenCalledWith('proj-1', { stage: 'Archived', entity_dissolution_date: '2026-10-31' });
  });

  it('blocks clearing the dissolution date of an already-Archived project', async () => {
    const { updateFormationRecord } = await render({ project: stored({ stage: 'Archived', entity_dissolution_date: '2026-10-31' }) });
    state().dissolutionDate.set('');

    await save();

    expect(fixture.nativeElement.textContent).toContain('Archiving needs a dissolution date.');
    expect(updateFormationRecord).not.toHaveBeenCalled();
  });

  it('asks for confirmation before Active, then saves on confirm', async () => {
    const { updateFormationRecord } = await render();
    state().stage.set('Active');

    await save();

    const confirmation = query('[data-testid="formation-record-confirmation"]');
    expect(confirmation?.textContent).toContain('completes its formation.');
    expect(confirmation?.textContent).not.toMatch(/required item|checklist|formation items/i);
    expect(updateFormationRecord).not.toHaveBeenCalled();

    await save();

    expect(updateFormationRecord).toHaveBeenCalledWith('proj-1', { stage: 'Active' });
  });

  it('describes Formation - Disengaged as a stage change, with no item wording', async () => {
    await render();
    state().stage.set('Formation - Disengaged');

    await save();

    const text = query('[data-testid="formation-record-confirmation"]')?.textContent ?? '';
    expect(text).toContain('changes its formation stage');
    expect(text).not.toMatch(/required item|checklist|formation items/i);
  });

  it('drops a pending confirmation when the stage pick changes', async () => {
    await render();
    state().stage.set('Active');
    await save();
    expect(query('[data-testid="formation-record-confirmation"]')).not.toBeNull();

    state().stage.set('Formation - On Hold');
    fixture.detectChanges();

    expect(query('[data-testid="formation-record-confirmation"]')).toBeNull();
  });

  it('does not ask for confirmation when moving between formation sub-stages', async () => {
    const { updateFormationRecord } = await render();
    state().stage.set('Formation - On Hold');

    await save();

    expect(query('[data-testid="formation-record-confirmation"]')).toBeNull();
    expect(updateFormationRecord).toHaveBeenCalledWith('proj-1', { stage: 'Formation - On Hold' });
  });

  it('keeps a stored Confidential stage visible but never sends it unless the user changed the stage', async () => {
    const { updateFormationRecord } = await render({ project: stored({ stage: 'Formation - Confidential' }) });
    state().legalEntityName.set('Renamed LLC');

    await save();

    expect(updateFormationRecord).toHaveBeenCalledWith('proj-1', { legal_entity_name: 'Renamed LLC' });
  });

  it('clears the legal entity type through the empty "Not set" option, which is separate from the real "None" value', async () => {
    const { updateFormationRecord } = await render();
    state().legalEntityType.set('');

    await save();

    expect(updateFormationRecord).toHaveBeenCalledWith('proj-1', { legal_entity_type: '' });
  });

  it('shows a retry when the record cannot be read, and does not offer Save', async () => {
    const load = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })))
      .mockReturnValue(of(stored()));
    await render({ load });

    expect(query('[data-testid="formation-record-edit-load-error"]')).not.toBeNull();

    (query('[data-testid="formation-record-edit-retry"]') as HTMLElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(load).toHaveBeenCalledTimes(2);
    expect(query('[data-testid="formation-record-edit-load-error"]')).toBeNull();
    expect(state().stage()).toBe('Formation - Engaged');
  });

  it('ignores Save while the record is still loading', async () => {
    const { updateFormationRecord } = await render({ load: vi.fn(() => NEVER) });

    await save();

    expect(updateFormationRecord).not.toHaveBeenCalled();
  });

  it.each([
    [403, { code: 'NOT_PROJECT_WRITER' }, "You don't have permission to edit this project."],
    [403, { code: 'FORMATION_TEAM_REQUIRED' }, 'Only the formation team can change stage and legal entity.'],
    [400, { code: 'VALIDATION_ERROR' }, "That value can't be saved. Check the fields and try again."],
    [409, { code: 'FORMATION_RECORD_CONFLICT' }, 'Someone else changed this project. Reload to see the latest, then try again.'],
    [404, { code: 'NOT_FOUND' }, "This project couldn't be found."],
    [503, {}, "Couldn't save. Try again."],
  ])('maps a %s response to the table copy', async (status, body, copy) => {
    const update = vi.fn(() => throwError(() => new HttpErrorResponse({ status, error: body })));
    await render({ update });
    state().legalEntityName.set('Changed');

    await save();

    expect(query('[data-testid="formation-record-edit-error"]')?.textContent).toContain(copy);
    expect(!!query('[data-testid="formation-record-edit-reload"]')).toBe(status === 409);
  });

  it('stores None as a real value, not as a clear', async () => {
    const { updateFormationRecord } = await render();
    state().legalEntityType.set('None');

    await save();

    expect(updateFormationRecord).toHaveBeenCalledWith('proj-1', { legal_entity_type: 'None' });
  });

  it('shows the archive copy when the BFF reports the dissolution date rule on the merged record', async () => {
    const update = vi.fn(() =>
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: {
              code: 'VALIDATION_ERROR',
              errors: [{ field: 'entity_dissolution_date', message: 'Archiving needs a dissolution date.', code: 'DISSOLUTION_DATE_REQUIRED' }],
            },
          })
      )
    );
    await render({ update, project: stored({ entity_dissolution_date: '2026-09-30' }) });
    state().stage.set('Archived');

    await save();
    await save();

    expect(query('[data-testid="formation-record-edit-error"]')?.textContent).toContain('Archiving needs a dissolution date.');
  });

  it('keeps the generic invalid-value copy for a malformed date on the same field', async () => {
    const update = vi.fn(() =>
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: {
              code: 'VALIDATION_ERROR',
              errors: [
                { field: 'entity_dissolution_date', message: "That value can't be saved. Check the fields and try again.", code: 'FIELD_VALIDATION_ERROR' },
              ],
            },
          })
      )
    );
    await render({ update, project: stored({ entity_dissolution_date: '2026-09-30' }) });
    state().stage.set('Archived');
    state().dissolutionDate.set('2026-10-31');

    await save();
    await save();

    const text = query('[data-testid="formation-record-edit-error"]')?.textContent ?? '';
    expect(text).toContain("That value can't be saved. Check the fields and try again.");
    expect(text).not.toContain('Archiving needs a dissolution date.');
  });

  it('disables Cancel while the save is pending and closes with true once it lands', async () => {
    const pending = new Subject<Project>();
    const { close } = await render({ update: vi.fn(() => pending) });
    state().legalEntityName.set('Changed');

    await save();

    expect((query('[data-testid="formation-record-cancel"] button') as HTMLButtonElement).disabled).toBe(true);

    pending.next(stored());
    pending.complete();
    await fixture.whenStable();

    expect(close).toHaveBeenCalledWith(true);
  });

  it('closes the drawer with true after a successful save and leaves the success toast to the card that owns the write', async () => {
    const { add, close } = await render();
    state().legalEntityName.set('Changed');

    await save();

    expect(close).toHaveBeenCalledWith(true);
    expect(add).not.toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
  });

  it('ignores the outcome once it has been destroyed mid-save (the write itself is not its to cancel)', async () => {
    const pending = new Subject<Project>();
    const { close } = await render({ update: vi.fn(() => pending) });
    state().legalEntityName.set('Changed');
    await save();

    fixture.destroy();
    pending.next(stored());
    pending.complete();

    expect(pending.observed).toBe(false);
    expect(close).not.toHaveBeenCalled();
  });

  it('closes with false on cancel', async () => {
    const { close } = await render();

    (query('[data-testid="formation-record-cancel"]') as HTMLElement).click();

    expect(close).toHaveBeenCalledWith(false);
  });

  describe('formation committee and mailing list (#7190)', () => {
    it('loads the markers and the project’s own committees and lists, and sends only the marker that changed', async () => {
      const { getFormationSources, updateFormationRecord, updateFormationSources } = await render({ sources: SOURCES });
      state().formationMailingListUid.set('list-1');

      await save();

      expect(getFormationSources).toHaveBeenCalledWith('proj-1');
      expect(updateFormationSources).toHaveBeenCalledWith({ formation_mailing_list_uid: 'list-1' });
      expect(updateFormationRecord).not.toHaveBeenCalled();
    });

    it('clears a marker with an empty string', async () => {
      const { updateFormationSources } = await render({ sources: SOURCES });
      state().formationCommitteeUid.set('');

      await save();

      expect(updateFormationSources).toHaveBeenCalledWith({ formation_committee_uid: '' });
    });

    it('sends the record and the markers together when both changed, and closes once both saved', async () => {
      const { updateFormationRecord, updateFormationSources, close } = await render({ sources: SOURCES });
      state().legalEntityName.set('Cascade Data Inc.');
      state().formationCommitteeUid.set('committee-2');

      await save();

      expect(updateFormationRecord).toHaveBeenCalledWith('proj-1', { legal_entity_name: 'Cascade Data Inc.' });
      expect(updateFormationSources).toHaveBeenCalledWith({ formation_committee_uid: 'committee-2' });
      expect(close).toHaveBeenCalledWith(true);
    });

    it('keeps the drawer open and says the record saved when only the markers failed', async () => {
      const { close, updateFormationRecord } = await render({
        sources: SOURCES,
        updateSources: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 500 }))),
      });
      state().legalEntityName.set('Cascade Data Inc.');
      state().formationCommitteeUid.set('committee-2');

      await save();

      expect(close).not.toHaveBeenCalled();
      expect(query('[data-testid="formation-record-edit-error"]')?.textContent).toContain('stage and legal entity were saved');
      expect(query('[data-testid="formation-record-edit-error"]')?.textContent).toContain("Couldn't save. Try again.");

      // A retry resends only the markers: the record is now the baseline.
      await save();
      expect(updateFormationRecord).toHaveBeenCalledTimes(1);
    });

    it('keeps the drawer open and says the markers saved when only the record failed', async () => {
      const { close, updateFormationRecord, updateFormationSources } = await render({
        sources: SOURCES,
        update: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 500 }))),
      });
      state().legalEntityName.set('Cascade Data Inc.');
      state().formationCommitteeUid.set('committee-2');

      await save();

      expect(close).not.toHaveBeenCalled();
      expect(query('[data-testid="formation-record-edit-error"]')?.textContent).toContain('formation committee and mailing list were saved');

      // A retry resends only the record: the markers are now the baseline.
      await save();
      expect(updateFormationRecord).toHaveBeenCalledTimes(2);
      expect(updateFormationSources).toHaveBeenCalledTimes(1);
    });

    it('offers "Reload latest" when the markers write conflicts even though the record write failed for another reason', async () => {
      await render({
        sources: SOURCES,
        update: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 500 }))),
        updateSources: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 409 }))),
      });
      state().legalEntityName.set('Cascade Data Inc.');
      state().formationCommitteeUid.set('committee-2');

      await save();

      expect(query('[data-testid="formation-record-edit-reload"]')).not.toBeNull();
    });

    it('explains a refused markers-only save in terms of the markers, not the record', async () => {
      await render({
        sources: SOURCES,
        updateSources: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 403, error: { code: FORMATION_TEAM_REQUIRED_CODE } }))),
      });
      state().formationCommitteeUid.set('committee-2');

      await save();

      expect(query('[data-testid="formation-record-edit-error"]')?.textContent).toContain('formation committee and mailing list');
    });

    it('ignores a late failure from a sources read that a newer read replaced', async () => {
      const first = new Subject<FormationSourcesResponse>();
      const loadSources = vi.fn().mockReturnValueOnce(first).mockReturnValue(of(SOURCES));
      await render({ loadSources });

      state().onReloadSources();
      first.error(new HttpErrorResponse({ status: 500 }));
      fixture.detectChanges();
      await fixture.whenStable();

      expect(loadSources).toHaveBeenCalledTimes(2);
      expect(query('[data-testid="formation-record-sources-load-error"]')).toBeNull();
      expect(query('[data-testid="formation-record-formation-committee"]')).not.toBeNull();
    });

    it('says why the markers were rejected when the record saved, so the same pick is not simply retried', async () => {
      await render({
        sources: SOURCES,
        updateSources: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 400, error: { code: INVALID_FORMATION_SOURCE_CODE } }))),
      });
      state().legalEntityName.set('Cascade Data Inc.');
      state().formationCommitteeUid.set('committee-2');

      await save();

      const text = query('[data-testid="formation-record-edit-error"]')?.textContent ?? '';
      expect(text).toContain('stage and legal entity were saved');
      expect(text).toContain('Pick one from the list');
    });

    it('shows a toast for a failure the drawer never got to show because it was dismissed while the other write was pending', async () => {
      const { add } = await render({
        sources: SOURCES,
        update: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 500 }))),
        updateSources: vi.fn(() => NEVER),
      });
      state().legalEntityName.set('Cascade Data Inc.');
      state().formationCommitteeUid.set('committee-2');

      state().onSave();
      fixture.destroy();

      expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: 'Not saved' }));
    });

    it('still saves the record fields, and sends no markers, when the committees and lists could not be loaded', async () => {
      const { updateFormationRecord, updateFormationSources } = await render({
        loadSources: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 500 }))),
      });

      expect(query('[data-testid="formation-record-sources-load-error"]')).not.toBeNull();
      state().legalEntityName.set('Cascade Data Inc.');
      await save();

      expect(updateFormationRecord).toHaveBeenCalledWith('proj-1', { legal_entity_name: 'Cascade Data Inc.' });
      expect(updateFormationSources).not.toHaveBeenCalled();
    });
  });

  describe('Formation Lead (#7827)', () => {
    const STORED_LEAD = { name: 'Sam Old', email: 'sam.old@example.test', avatar: 'https://example.test/a.png' };
    const WITH_LEAD: FormationSourcesResponse = { ...SOURCES, formation_lead: STORED_LEAD };

    /** The field's protected handlers, driven the way the people search and the typed inputs call them. */
    interface LeadField {
      onPicked(user: { first_name: string; last_name: string; email: string }): void;
      onCleared(): void;
      onEnterManually(): void;
      onBackToSearch(): void;
      onNameTyped(name: string): void;
      onEmailTyped(email: string): void;
    }
    const field = (): LeadField => fixture.debugElement.query(By.directive(FormationLeadFieldComponent)).componentInstance as unknown as LeadField;
    const leadError = (): string => query('[data-testid="formation-record-lead"]')?.textContent ?? '';

    it('sends a lead picked from the people search, and nothing else', async () => {
      const { updateFormationSources, updateFormationRecord, close } = await render({ sources: SOURCES });
      field().onPicked({ first_name: 'Pat', last_name: 'Lead', email: 'pat.lead@example.test' });

      await save();

      expect(updateFormationSources).toHaveBeenCalledWith({ formation_lead: { name: 'Pat Lead', email: 'pat.lead@example.test' } });
      expect(updateFormationRecord).not.toHaveBeenCalled();
      expect(close).toHaveBeenCalledWith(true);
    });

    it('sends a contact typed by name and email, trimmed', async () => {
      const { updateFormationSources } = await render({ sources: SOURCES });
      field().onEnterManually();
      field().onNameTyped(' Pat Lead ');
      field().onEmailTyped(' pat.lead@example.test ');

      await save();

      expect(updateFormationSources).toHaveBeenCalledWith({ formation_lead: { name: 'Pat Lead', email: 'pat.lead@example.test' } });
    });

    it('clears the stored lead with {}', async () => {
      const { updateFormationSources } = await render({ sources: WITH_LEAD });
      field().onCleared();

      await save();

      expect(updateFormationSources).toHaveBeenCalledWith({ formation_lead: {} });
    });

    it('does not send an unchanged lead, even after opening manual entry', async () => {
      const { updateFormationSources, add } = await render({ sources: WITH_LEAD });
      field().onEnterManually();
      field().onBackToSearch();

      await save();

      expect(updateFormationSources).not.toHaveBeenCalled();
      expect(add).toHaveBeenCalledWith(expect.objectContaining({ summary: 'Nothing to save' }));
    });

    it('blocks a half-typed contact with an inline message', async () => {
      const { updateFormationSources } = await render({ sources: SOURCES });
      field().onEnterManually();
      field().onNameTyped('Pat Lead');

      await save();

      expect(leadError()).toContain('Enter both a name and a valid email address');
      expect(updateFormationSources).not.toHaveBeenCalled();
    });

    it('stops once on text typed in the search but never picked, then lets the save through', async () => {
      const { updateFormationSources } = await render({ sources: SOURCES });
      const picker = fixture.debugElement.query(By.directive(UserSearchComponent)).componentInstance as UserSearchComponent;
      (picker as unknown as { userSearchForm: FormGroup }).userSearchForm.get('userSearch')?.setValue('Pat', { emitEvent: false });
      picker.onSearchBlur();
      state().formationCommitteeUid.set('committee-2');

      await save();

      expect(leadError()).toContain('Pick someone from the list');
      expect(updateFormationSources).not.toHaveBeenCalled();

      picker.onManualEntry.emit();
      fixture.detectChanges();
      expect(leadError()).not.toContain('Pick someone from the list');

      await save();
      expect(updateFormationSources).toHaveBeenCalledWith({ formation_committee_uid: 'committee-2' });
    });

    it('says the Formation Lead was saved when only the record failed', async () => {
      await render({ sources: SOURCES, update: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 500 }))) });
      field().onPicked({ first_name: 'Pat', last_name: 'Lead', email: 'pat.lead@example.test' });
      state().legalEntityName.set('Cascade Data Inc.');

      await save();

      expect(query('[data-testid="formation-record-edit-error"]')?.textContent).toContain('The Formation Lead was saved');
    });

    it('says the record saved and the lead did not, and why, when the lead is refused while impersonating', async () => {
      const { close } = await render({
        sources: SOURCES,
        updateSources: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 403, error: { code: IMPERSONATION_READ_ONLY_ERROR_CODE } }))),
      });
      field().onPicked({ first_name: 'Pat', last_name: 'Lead', email: 'pat.lead@example.test' });
      state().legalEntityName.set('Cascade Data Inc.');

      await save();

      const text = query('[data-testid="formation-record-edit-error"]')?.textContent ?? '';
      expect(text).toContain("the Formation Lead wasn't");
      expect(text).toContain('while impersonating');
      expect(close).not.toHaveBeenCalled();
    });

    it('hides the lead field when the stored settings could not be read', async () => {
      await render({ loadSources: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 500 }))) });

      expect(query('[data-testid="formation-record-lead"]')).toBeNull();
    });
  });
});
