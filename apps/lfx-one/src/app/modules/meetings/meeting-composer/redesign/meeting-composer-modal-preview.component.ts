// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, type Signal } from '@angular/core';
import { FormArray } from '@angular/forms';
import {
  MEETING_COMPOSER_FEATURE_ICONS,
  MEETING_COMPOSER_FEATURE_LABELS,
  MEETING_FEATURE_BY_KEY,
  MEETING_PLATFORMS,
  MEETING_TYPE_OPTIONS,
} from '@lfx-one/shared/constants';
import { MeetingVisibility } from '@lfx-one/shared/enums';
import type { MeetingComposerPreviewOrganizer, MeetingComposerPreviewRow, MeetingRegistrantWithState, UiAvatarItem } from '@lfx-one/shared/interfaces';
import {
  buildComposerPreviewOrganizer,
  buildRecurrenceSummary,
  convertRecurrenceToPattern,
  formatComposerPreviewGuests,
  formatComposerPreviewResources,
  formatComposerPreviewWhen,
  isSameOccurrenceId,
} from '@lfx-one/shared/utils';
import { UserService } from '@services/user.service';
import { UiAvatarGroupComponent } from '@shared/uikit/avatar/avatar-group.component';

import { MeetingComposerFormService } from '../meeting-composer-form.service';

/** Live summary card in the composer modal's right column, for both create and edit. */
@Component({
  selector: 'lfx-meeting-composer-modal-preview',
  imports: [UiAvatarGroupComponent],
  templateUrl: './meeting-composer-modal-preview.component.html',
})
export class MeetingComposerModalPreviewComponent {
  private readonly formService = inject(MeetingComposerFormService);
  private readonly userService = inject(UserService);

  protected readonly startDate: Signal<Date | null> = this.initStartDate();
  protected readonly month: Signal<string> = computed(() => this.startDate()?.toLocaleDateString('en-US', { month: 'short' }) ?? '');
  protected readonly day: Signal<string> = computed(() => String(this.startDate()?.getDate() ?? ''));
  protected readonly title: Signal<string> = computed(() => ((this.controlValue('title') as string | null) ?? '').trim());
  protected readonly when: Signal<string | null> = this.initWhen();
  protected readonly typeRow: Signal<MeetingComposerPreviewRow | null> = this.initTypeRow();
  protected readonly organizer: Signal<MeetingComposerPreviewOrganizer | null> = this.initOrganizer();
  protected readonly isPublic: Signal<boolean> = computed(() => this.controlValue('visibility') === MeetingVisibility.PUBLIC);
  /** True once a visibility is picked; a new meeting starts with none, so the row shows a placeholder until then. */
  protected readonly hasVisibility: Signal<boolean> = computed(() => !!this.controlValue('visibility'));
  /** Only the parts the organizer has picked; empty while neither visibility nor join restriction is chosen. */
  protected readonly accessLabel: Signal<string> = computed(() => {
    const visibility = this.controlValue('visibility');
    const restricted = this.controlValue('restricted');
    const parts: string[] = [];
    if (visibility) parts.push(this.isPublic() ? 'Public' : 'Private');
    if (restricted === true) parts.push('Invited only');
    if (restricted === false) parts.push('Anyone with link');
    return parts.join(' · ');
  });
  protected readonly recurrence: Signal<string> = this.initRecurrence();
  protected readonly platform: Signal<string> = computed(() => MEETING_PLATFORMS.find((option) => option.value === this.controlValue('platform'))?.label ?? '');
  protected readonly features: Signal<MeetingComposerPreviewRow[]> = this.initFeatures();
  protected readonly people: Signal<UiAvatarItem[]> = this.initPeople();
  protected readonly guestsLabel: Signal<string | null> = this.initGuestsLabel();
  protected readonly resources: Signal<string | null> = this.initResources();

  private initStartDate(): Signal<Date | null> {
    return computed(() => {
      const value = this.controlValue('startDate');

      return value instanceof Date && !Number.isNaN(value.getTime()) ? value : null;
    });
  }

  private initWhen(): Signal<string | null> {
    return computed(() => {
      const date = this.startDate();
      const time = (this.controlValue('startTime') as string | null) ?? '';

      return date && time ? formatComposerPreviewWhen(date, time, this.formService.effectiveDuration()) : null;
    });
  }

  private initTypeRow(): Signal<MeetingComposerPreviewRow | null> {
    return computed(() => {
      const option = MEETING_TYPE_OPTIONS.find((candidate) => candidate.value === this.controlValue('meeting_type'));

      return option ? { label: `${option.label} meeting`, icon: option.info?.icon ?? 'fa-light fa-tag' } : null;
    });
  }

  private initOrganizer(): Signal<MeetingComposerPreviewOrganizer | null> {
    return computed(() =>
      buildComposerPreviewOrganizer(
        { name: (this.controlValue('ownerName') as string | null) ?? '', email: (this.controlValue('ownerEmail') as string | null) ?? '' },
        this.userService.user()?.email ?? '',
        this.formService.isEditMode(),
        this.activeGuests().map((guest) => ({ name: this.guestName(guest), email: guest.email ?? '', host: !!guest.host }))
      )
    );
  }

  private initRecurrence(): Signal<string> {
    return computed(() => {
      this.formService.revision();

      if (this.controlValue('isRecurring') !== true) {
        return 'Does not repeat';
      }

      const recurrence = this.formService.recurrencePayload();

      return recurrence ? buildRecurrenceSummary(convertRecurrenceToPattern(recurrence)).fullSummary : 'Repeats';
    });
  }

  private initFeatures(): Signal<MeetingComposerPreviewRow[]> {
    return computed(() => {
      this.formService.revision();
      const form = this.formService.form();

      return (Object.keys(MEETING_FEATURE_BY_KEY) as (keyof typeof MEETING_FEATURE_BY_KEY)[])
        .filter((key) => {
          const control = form.get(key);
          return !!control?.enabled && control.value === true;
        })
        .map((key) => ({ label: MEETING_COMPOSER_FEATURE_LABELS[key], icon: MEETING_COMPOSER_FEATURE_ICONS[key] ?? MEETING_FEATURE_BY_KEY[key].icon }));
    });
  }

  private initPeople(): Signal<UiAvatarItem[]> {
    return computed(() => this.activeGuests().map((guest) => ({ name: this.guestName(guest), src: guest.avatar_url ?? '' })));
  }

  private initGuestsLabel(): Signal<string | null> {
    return computed(() => {
      const groups = (this.controlValue('committees') as unknown[] | null)?.length ?? 0;

      return formatComposerPreviewGuests(this.activeGuests().length, groups);
    });
  }

  private initResources(): Signal<string | null> {
    return computed(() => {
      this.formService.revision();
      const deleted = new Set(this.formService.pendingAttachmentDeletions());
      const savedFiles = this.formService.attachments().filter((attachment) => attachment.type === 'file' && !deleted.has(attachment.uid));
      const pendingFiles = (this.controlValue('attachments') as unknown[] | null)?.length ?? 0;
      // Saved links are seeded into `important_links` on edit, so that array alone holds every link.
      const links = (this.formService.form().get('important_links') as FormArray | null)?.length ?? 0;
      const documents = savedFiles.length + pendingFiles;

      return formatComposerPreviewResources(documents, links);
    });
  }

  // An occurrence edit leaves out registrations made for other occurrences, as the guests section does.
  private activeGuests(): MeetingRegistrantWithState[] {
    const occurrenceId = this.formService.occurrence()?.occurrence_id ?? this.formService.occurrenceId();
    const isOccurrenceEdit = this.formService.isOccurrenceEdit();

    return this.formService
      .guests()
      .filter((guest) => guest.state !== 'deleted' && (!isOccurrenceEdit || !guest.occurrence_id || isSameOccurrenceId(guest.occurrence_id, occurrenceId)));
  }

  private guestName(guest: MeetingRegistrantWithState): string {
    return [guest.first_name, guest.last_name].filter(Boolean).join(' ') || guest.email || '';
  }

  /** Reads a control's value through `revision()`, which is what makes form state reactive here. */
  private controlValue(control: string): unknown {
    this.formService.revision();

    return this.formService.form().get(control)?.value ?? null;
  }
}
