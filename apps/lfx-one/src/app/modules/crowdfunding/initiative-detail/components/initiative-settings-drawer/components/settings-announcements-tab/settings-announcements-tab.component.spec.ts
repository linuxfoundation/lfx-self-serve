// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { RichEditorComponent } from '@components/rich-editor/rich-editor.component';
import { CROWDFUNDING_ANNOUNCEMENT_DESCRIPTION_MAX_CHARS, CROWDFUNDING_ANNOUNCEMENT_TITLE_MAX_BYTES } from '@lfx-one/shared/constants';
import { FundType } from '@lfx-one/shared/enums';
import { Announcement, InitiativeDetail } from '@lfx-one/shared/interfaces';
import { CrowdfundingService } from '@services/crowdfunding.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { SettingsAnnouncementsTabComponent } from './settings-announcements-tab.component';

// Same class with no DOM, for assertions on forms and signals only.
@Component({ selector: 'lfx-settings-announcements-tab-state-only', template: '', providers: [ConfirmationService] })
class StateOnlySettingsAnnouncementsTab extends SettingsAnnouncementsTabComponent {}

// The real editor loads Tiptap lazily, which outlives the test; the full render only needs the title field.
@Component({ selector: 'lfx-rich-editor', template: '' })
class StubRichEditorComponent {
  public readonly form = input.required<FormGroup>();
  public readonly control = input.required<string>();
  public readonly placeholder = input<string>('');
  public readonly editorStyle = input<Record<string, string>>({});
  public readonly dataTest = input<string>();
}

const INITIATIVE: InitiativeDetail = {
  id: 'synthetic-initiative-1',
  slug: 'synthetic-initiative',
  name: 'Synthetic Initiative',
  description: '',
  status: 'published',
  initiativeType: FundType.GENERAL_FUND,
  color: '',
  createdOn: '2026-01-01T00:00:00Z',
  updatedOn: '2026-01-01T00:00:00Z',
  isOwner: true,
};

const ANNOUNCEMENT: Announcement = {
  id: 'a1',
  initiativeId: INITIATIVE.id,
  createdBy: 'synthetic-user',
  title: 'Update',
  description: '<p>Body</p>',
  createdOn: '2026-01-02T00:00:00Z',
  updatedOn: '2026-01-02T00:00:00Z',
};

type AnnouncementForm = FormGroup<{ title: FormControl<string | null>; description: FormControl<string | null> }>;

// Reads protected members; the template binds them, so they are the component's working surface.
interface TabInternals {
  addForm: AnnouncementForm;
  editForm: AnnouncementForm;
  addTitleTooLong: () => boolean;
  addMessageTooLong: () => boolean;
  editTitleTooLong: () => boolean;
  editMessageTooLong: () => boolean;
  startAdd: () => void;
  startEdit: (a: Announcement) => void;
  onAdd: () => Promise<void>;
  onEdit: (a: Announcement) => Promise<void>;
}

// 128 two-byte letters: under 255 characters, over 255 bytes.
const TITLE_OVER_BYTES = 'é'.repeat(128);
const MESSAGE_OVER_LIMIT = `<p>${'x'.repeat(CROWDFUNDING_ANNOUNCEMENT_DESCRIPTION_MAX_CHARS)}</p>`;

function setup(component: typeof SettingsAnnouncementsTabComponent = StateOnlySettingsAnnouncementsTab) {
  const createAnnouncement = vi.fn(() => of(ANNOUNCEMENT));
  const updateAnnouncement = vi.fn(() => of(ANNOUNCEMENT));
  TestBed.configureTestingModule({
    imports: [component],
    providers: [
      provideNoopAnimations(),
      { provide: CrowdfundingService, useValue: { createAnnouncement, updateAnnouncement, getAnnouncements: () => of({ data: [], totalCount: 0 }) } },
      { provide: MessageService, useValue: { add: vi.fn() } },
    ],
  });
  if (component === SettingsAnnouncementsTabComponent) {
    TestBed.overrideComponent(SettingsAnnouncementsTabComponent, {
      remove: { imports: [RichEditorComponent] },
      add: { imports: [StubRichEditorComponent] },
    });
  }
  const fixture = TestBed.createComponent(component);
  // Not visible, so the tab does not load announcements on creation.
  fixture.componentRef.setInput('visible', false);
  fixture.componentRef.setInput('initiative', INITIATIVE);
  fixture.detectChanges();
  return { fixture, tab: fixture.componentInstance as unknown as TabInternals, createAnnouncement, updateAnnouncement };
}

describe('SettingsAnnouncementsTabComponent limits', () => {
  it('accepts a title at the upstream byte limit, longer than the old 200-character cap', async () => {
    const { tab, createAnnouncement } = setup();
    tab.addForm.setValue({ title: 't'.repeat(CROWDFUNDING_ANNOUNCEMENT_TITLE_MAX_BYTES), description: '<p>Body</p>' });

    expect(tab.addTitleTooLong()).toBe(false);
    await tab.onAdd();
    expect(createAnnouncement).toHaveBeenCalledTimes(1);
  });

  it('flags a title over the byte limit and does not send it', async () => {
    const { tab, createAnnouncement } = setup();
    tab.addForm.setValue({ title: TITLE_OVER_BYTES, description: '<p>Body</p>' });

    expect(tab.addTitleTooLong()).toBe(true);
    await tab.onAdd();
    expect(createAnnouncement).not.toHaveBeenCalled();
  });

  it('counts the trimmed title, as the server does', () => {
    const { tab } = setup();
    tab.addForm.setValue({ title: `  ${'t'.repeat(CROWDFUNDING_ANNOUNCEMENT_TITLE_MAX_BYTES)}  `, description: '<p>Body</p>' });

    expect(tab.addTitleTooLong()).toBe(false);
  });

  it('flags a message over the limit and does not send it', async () => {
    const { tab, createAnnouncement } = setup();
    tab.addForm.setValue({ title: 'Update', description: MESSAGE_OVER_LIMIT });

    expect(tab.addMessageTooLong()).toBe(true);
    expect(tab.addTitleTooLong()).toBe(false);
    await tab.onAdd();
    expect(createAnnouncement).not.toHaveBeenCalled();
  });

  it('applies both limits on the edit form', async () => {
    const { tab, updateAnnouncement } = setup();
    tab.startEdit(ANNOUNCEMENT);

    tab.editForm.setValue({ title: TITLE_OVER_BYTES, description: MESSAGE_OVER_LIMIT });
    expect(tab.editTitleTooLong()).toBe(true);
    expect(tab.editMessageTooLong()).toBe(true);
    await tab.onEdit(ANNOUNCEMENT);
    expect(updateAnnouncement).not.toHaveBeenCalled();

    tab.editForm.setValue({ title: 'Update', description: '<p>Body</p>' });
    expect(tab.editTitleTooLong()).toBe(false);
    expect(tab.editMessageTooLong()).toBe(false);
    await tab.onEdit(ANNOUNCEMENT);
    expect(updateAnnouncement).toHaveBeenCalledTimes(1);
  });

  it('shows the title error under the field and links it to the input', () => {
    const { fixture, tab } = setup(SettingsAnnouncementsTabComponent);
    tab.startAdd();
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('[data-testid="settings-announcement-add-title-error"]')).toBeNull();

    tab.addForm.controls.title.setValue(TITLE_OVER_BYTES);
    fixture.detectChanges();

    const error = host.querySelector('[data-testid="settings-announcement-add-title-error"]');
    expect(error?.getAttribute('role')).toBe('alert');
    expect(error?.textContent).toContain(`${CROWDFUNDING_ANNOUNCEMENT_TITLE_MAX_BYTES} characters or fewer`);
    const input = host.querySelector('input[data-test="add-announcement-title"]');
    expect(input?.getAttribute('aria-describedby')).toBe('add-announcement-title-error');
    expect(input?.getAttribute('aria-invalid')).toBe('true');
  });
});
