// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { PROJECT_CLA_PREVIEW_DEBOUNCE_MS, PROJECT_CLA_WIZARD_COPY, PROJECT_CLA_WIZARD_ERRORS } from '@lfx-one/shared/constants';
import type { ProjectClaWizardContext } from '@lfx-one/shared/interfaces';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectClaWizardTemplateStepComponent } from './project-cla-wizard-template-step.component';

const PROJECT_UID = '00000000-0000-4000-8000-000000000001';
const TEMPLATE_ID = 'synthetic-template';
const EMAIL = 'cla@project.example';
const COPY = PROJECT_CLA_WIZARD_COPY;

function wizardContext(overrides: Partial<ProjectClaWizardContext> = {}): ProjectClaWizardContext {
  return {
    projectUid: PROJECT_UID,
    projectName: 'Synthetic Project',
    topLevel: true,
    entity: { status: 'ok', name: 'Synthetic Foundation, Inc.' },
    templates: [
      { id: TEMPLATE_ID, name: 'Synthetic Style', description: 'For synthetic projects.' },
      { id: 'other-template', name: 'Other Style', description: 'For other projects.' },
    ],
    rows: [{ projectUid: PROJECT_UID, name: 'Synthetic Project', level: 0, activeChildren: 0, state: 'free', claGroupName: null }],
    blocked: null,
    ...overrides,
  };
}

describe('ProjectClaWizardTemplateStepComponent', () => {
  const createObjectURL = URL.createObjectURL;
  const revokeObjectURL = URL.revokeObjectURL;
  let form: FormGroup;
  let getClaGroupTemplatePreview: ReturnType<typeof vi.fn>;
  let created: string[];
  let revoked: string[];
  let fixture: ComponentFixture<ProjectClaWizardTemplateStepComponent>;

  const query = (id: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${id}"]`);
  const text = (id: string): string => query(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const button = (id: string): HTMLButtonElement => query(id)?.querySelector('button') as HTMLButtonElement;

  /** Two passes: the first lets the entries reach the preview request, the second paints its state. */
  const settle = (): void => {
    fixture.detectChanges();
    fixture.detectChanges();
  };

  const enter = (control: string, value: string): void => {
    form.controls[control].setValue(value);
    settle();
  };

  const waitForPreviews = (): void => {
    vi.advanceTimersByTime(PROJECT_CLA_PREVIEW_DEBOUNCE_MS);
    settle();
  };

  const setUp = async (context: ProjectClaWizardContext = wizardContext(), types = { iclaEnabled: true, cclaEnabled: true }): Promise<void> => {
    form = new FormGroup({
      name: new FormControl('Synthetic CLA', { nonNullable: true }),
      description: new FormControl('', { nonNullable: true }),
      iclaEnabled: new FormControl(types.iclaEnabled, { nonNullable: true }),
      cclaEnabled: new FormControl(types.cclaEnabled, { nonNullable: true }),
      templateId: new FormControl('', { nonNullable: true }),
      contactEmail: new FormControl('', { nonNullable: true }),
    });

    await TestBed.configureTestingModule({
      imports: [ProjectClaWizardTemplateStepComponent],
      providers: [{ provide: ProjectEasyclaService, useValue: { getClaGroupTemplatePreview } }],
    }).compileComponents();

    fixture = TestBed.createComponent(ProjectClaWizardTemplateStepComponent);
    fixture.componentRef.setInput('form', form);
    fixture.componentRef.setInput('context', context);
    fixture.detectChanges();
    await fixture.whenStable();
    vi.useFakeTimers();
    settle();
  };

  beforeEach(() => {
    created = [];
    revoked = [];
    URL.createObjectURL = vi.fn(() => {
      created.push(`blob:synthetic-${created.length + 1}`);
      return created[created.length - 1];
    });
    URL.revokeObjectURL = vi.fn((url: string) => {
      revoked.push(url);
    });
    getClaGroupTemplatePreview = vi.fn(() => of(new Blob(['%PDF-synthetic'])));
  });

  afterEach(() => {
    vi.useRealTimers();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
  });

  it('shows the support note, both names read-only, the legal guidance with its two links and the email helper', async () => {
    await setUp();

    expect(text('project-cla-wizard-support-note')).toBe(COPY.supportNote);
    expect(text('project-cla-wizard-project-name')).toBe('Synthetic Project');
    expect(text('project-cla-wizard-entity-name')).toBe('Synthetic Foundation, Inc.');
    expect(text('project-cla-wizard-legal-guidance')).toContain(COPY.legalGuidance);
    expect(query('project-cla-wizard-legal-email')?.getAttribute('href')).toBe(`mailto:${COPY.legalEmail}`);
    expect(query('project-cla-wizard-legal-learn-more')?.getAttribute('href')).toBe(COPY.legalLearnMoreUrl);
    expect(fixture.nativeElement.textContent).toContain(COPY.emailHelper);
  });

  it('asks for no preview until a template is picked and the email is valid', async () => {
    await setUp();

    expect(text('project-cla-wizard-preview-not-ready')).toBe(COPY.previewNotReady);

    enter('templateId', TEMPLATE_ID);
    expect(text('project-cla-wizard-template-description')).toBe('For synthetic projects.');
    enter('contactEmail', 'not-an-email');
    waitForPreviews();

    expect(text('project-cla-wizard-email-error')).toBe(COPY.emailInvalid);
    // A user who comes back to the field hears the error, and the picked template does not replace the field's name.
    expect(query('project-cla-wizard-email')?.querySelector('input')?.getAttribute('aria-describedby')).toContain('project-cla-wizard-email-error');
    expect(query('project-cla-wizard-template')?.querySelector('[role="combobox"]')?.getAttribute('aria-labelledby')).toBe('project-cla-wizard-template-label');
    expect(text('project-cla-wizard-preview-not-ready')).toBe(COPY.previewNotReady);
    expect(getClaGroupTemplatePreview).not.toHaveBeenCalled();
    expect(button('project-cla-wizard-next').disabled).toBe(true);
    expect(button('project-cla-wizard-download').disabled).toBe(true);
  });

  it('generates a preview of each chosen CLA type after the pause, Corporate first, and then opens Next and Download', async () => {
    await setUp();
    enter('templateId', TEMPLATE_ID);
    enter('contactEmail', ` ${EMAIL} `);

    expect(query('project-cla-wizard-preview-ccla')).not.toBeNull();
    expect(getClaGroupTemplatePreview).not.toHaveBeenCalled();
    expect(button('project-cla-wizard-next').disabled).toBe(true);

    waitForPreviews();

    const body = { templateId: TEMPLATE_ID, contactEmail: EMAIL };
    expect(getClaGroupTemplatePreview.mock.calls).toEqual([
      [PROJECT_UID, 'ccla', body],
      [PROJECT_UID, 'icla', body],
    ]);
    expect(text('project-cla-wizard-previews')).toContain(COPY.previewHeadings.ccla);
    expect(query('project-cla-wizard-preview-frame-ccla')?.getAttribute('src')).toBe('blob:synthetic-1');
    // The page marks the bytes as a PDF itself, so the frame can show nothing else.
    expect(vi.mocked(URL.createObjectURL).mock.calls.map(([blob]) => (blob as Blob).type)).toEqual(['application/pdf', 'application/pdf']);
    expect(query('project-cla-wizard-preview-frame-icla')?.getAttribute('src')).toBe('blob:synthetic-2');
    expect(query('project-cla-wizard-preview-open-icla')?.getAttribute('href')).toBe('blob:synthetic-2');
    expect(button('project-cla-wizard-next').disabled).toBe(false);
    expect(button('project-cla-wizard-download').disabled).toBe(false);
  });

  it('asks only for the CLA type that was chosen', async () => {
    await setUp(wizardContext(), { iclaEnabled: true, cclaEnabled: false });
    enter('templateId', TEMPLATE_ID);
    enter('contactEmail', EMAIL);
    waitForPreviews();

    expect(getClaGroupTemplatePreview).toHaveBeenCalledTimes(1);
    expect(getClaGroupTemplatePreview).toHaveBeenCalledWith(PROJECT_UID, 'icla', expect.anything());
    expect(query('project-cla-wizard-preview-ccla')).toBeNull();
  });

  it('generates the previews again when the template changes and releases the old blob addresses', async () => {
    await setUp();
    enter('templateId', TEMPLATE_ID);
    enter('contactEmail', EMAIL);
    waitForPreviews();

    enter('templateId', 'other-template');

    expect(revoked).toEqual(['blob:synthetic-1', 'blob:synthetic-2']);
    expect(query('project-cla-wizard-preview-frame-ccla')).toBeNull();
    expect(button('project-cla-wizard-next').disabled).toBe(true);

    waitForPreviews();

    expect(getClaGroupTemplatePreview).toHaveBeenLastCalledWith(PROJECT_UID, 'icla', { templateId: 'other-template', contactEmail: EMAIL });
    expect(query('project-cla-wizard-preview-frame-ccla')?.getAttribute('src')).toBe('blob:synthetic-3');
  });

  it('drops a late answer for older entries', async () => {
    const older = new Subject<Blob>();
    getClaGroupTemplatePreview.mockReturnValueOnce(older).mockReturnValueOnce(older);
    await setUp();
    enter('templateId', TEMPLATE_ID);
    enter('contactEmail', EMAIL);
    waitForPreviews();

    enter('contactEmail', 'legal@project.example');
    waitForPreviews();
    older.next(new Blob(['%PDF-older']));
    settle();

    expect(created).toEqual(['blob:synthetic-1', 'blob:synthetic-2']);
    expect(getClaGroupTemplatePreview).toHaveBeenLastCalledWith(PROJECT_UID, 'icla', { templateId: TEMPLATE_ID, contactEmail: 'legal@project.example' });
  });

  it('shows the error with Try again when a preview cannot be generated, keeps Next off, and tries again', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    getClaGroupTemplatePreview.mockReturnValueOnce(throwError(() => new Error('down')));
    await setUp();
    enter('templateId', TEMPLATE_ID);
    enter('contactEmail', EMAIL);
    waitForPreviews();

    expect(text('project-cla-wizard-preview-error-ccla')).toBe(PROJECT_CLA_WIZARD_ERRORS.previewFailed);
    expect(logged).toHaveBeenCalledWith('Failed to preview the CLA template:', 'ccla', 'unknown');
    expect(query('project-cla-wizard-preview-frame-icla')).not.toBeNull();
    expect(button('project-cla-wizard-next').disabled).toBe(true);
    expect(button('project-cla-wizard-download').disabled).toBe(true);

    button('project-cla-wizard-preview-retry-ccla').click();
    settle();
    waitForPreviews();

    expect(query('project-cla-wizard-preview-frame-ccla')).not.toBeNull();
    expect(button('project-cla-wizard-next').disabled).toBe(false);
  });

  it.each([
    ['no legal entity was found', { status: 'not-found' } as const, PROJECT_CLA_WIZARD_ERRORS.entityMissing],
    [
      'the legal entity has no formal name',
      { status: 'missing-name', legalProjectName: 'Synthetic Foundation' } as const,
      `Synthetic Foundation ${COPY.entityNameMissing}`,
    ],
  ])('stops the user when %s: the reason, a read-only email and no preview', async (_label, entity, message) => {
    await setUp(wizardContext({ entity }));
    enter('templateId', TEMPLATE_ID);
    enter('contactEmail', EMAIL);
    waitForPreviews();

    expect(text('project-cla-wizard-entity-missing')).toBe(message);
    expect(query('project-cla-wizard-email')?.querySelector('input')?.readOnly).toBe(true);
    expect(getClaGroupTemplatePreview).not.toHaveBeenCalled();
    expect(button('project-cla-wizard-next').disabled).toBe(true);
  });

  it('downloads the shown previews as ccla.pdf and icla.pdf', async () => {
    const downloads: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(`${this.download} ${this.getAttribute('href')}`);
    });
    await setUp();
    enter('templateId', TEMPLATE_ID);
    enter('contactEmail', EMAIL);
    waitForPreviews();

    button('project-cla-wizard-download').click();

    expect(downloads).toEqual(['ccla.pdf blob:synthetic-1', 'icla.pdf blob:synthetic-2']);
  });

  it('keeps Next off while the page says the next step is not there, and reports Go Back', async () => {
    await setUp();
    fixture.componentRef.setInput('nextDisabled', true);
    const back = vi.fn();
    fixture.componentInstance.back.subscribe(back);
    enter('templateId', TEMPLATE_ID);
    enter('contactEmail', EMAIL);
    waitForPreviews();

    button('project-cla-wizard-back').click();

    expect(button('project-cla-wizard-next').disabled).toBe(true);
    expect(button('project-cla-wizard-download').disabled).toBe(false);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('releases the blob addresses when the step goes away', async () => {
    await setUp();
    enter('templateId', TEMPLATE_ID);
    enter('contactEmail', EMAIL);
    waitForPreviews();

    fixture.destroy();

    expect(revoked).toEqual(['blob:synthetic-1', 'blob:synthetic-2']);
  });
});
