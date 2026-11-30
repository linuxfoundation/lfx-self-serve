// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, type Signal } from '@angular/core';
import { FormArray } from '@angular/forms';
import { MEETING_FEATURE_BY_KEY, MEETING_PLATFORMS, MEETING_TYPE_OPTIONS } from '@lfx-one/shared/constants';
import { MeetingVisibility } from '@lfx-one/shared/enums';
import type { MeetingComposerPreviewRow, MeetingRegistrantWithState, UiAvatarItem } from '@lfx-one/shared/interfaces';
import {
  buildRecurrenceSummary,
  convertRecurrenceToPattern,
  formatComposerPreviewGuests,
  formatComposerPreviewResources,
  formatComposerPreviewWhen,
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
  protected readonly title: Signal<string> = computed(() => ((this.controlValue('title') as string | null) ?? '').trim());
  protected readonly when: Signal<string | null> = this.initWhen();
  protected readonly typeRow: Signal<MeetingComposerPreviewRow | null> = this.initTypeRow();
  protected readonly organizer: Signal<{ label: string; tip: string } | null> = this.initOrganizer();
  protected readonly isPublic: Signal<boolean> = computed(() => this.controlValue('visibility') === MeetingVisibility.PUBLIC);
  protected readonly accessLabel: Signal<string> = computed(
    () => `${this.isPublic() ? 'Public' : 'Private'} · ${this.controlValue('restricted') === false ? 'Anyone with link' : 'Invited only'}`
  );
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

  /** `Organized by You +2`: the chosen organizer, or the creator on a create, plus any other hosts. */
  private initOrganizer(): Signal<{ label: string; tip: string } | null> {
    return computed(() => {
      const ownerName = ((this.controlValue('ownerName') as string | null) ?? '').trim();
      const ownerEmail = ((this.controlValue('ownerEmail') as string | null) ?? '').trim().toLowerCase();
      const me = this.userService.user()?.email?.toLowerCase() ?? '';

      // An edit without a saved organizer has no one we can name.
      if (!ownerName && !ownerEmail && this.formService.isEditMode()) {
        return null;
      }

      const ownerIsMe = (!ownerName && !ownerEmail) || (!!ownerEmail && ownerEmail === me);
      const ownerKey = ownerIsMe ? me : ownerEmail;
      const owner = ownerIsMe ? 'You' : ownerName || ownerEmail;
      const hosts = this.activeGuests()
        .filter((guest) => guest.host && guest.email?.toLowerCase() !== ownerKey)
        .map((guest) => (guest.email?.toLowerCase() === me ? 'You' : this.guestName(guest)));

      return {
        label: `Organized by ${owner}${hosts.length ? ` +${hosts.length}` : ''}`,
        tip: [owner, ...hosts].join(', '),
      };
    });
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

      return Object.values(MEETING_FEATURE_BY_KEY)
        .filter((feature) => {
          const control = form.get(feature.key);
          return !!control?.enabled && control.value === true;
        })
        .map((feature) => ({ label: feature.title, icon: feature.icon }));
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
      const saved = this.formService.attachments().filter((attachment) => !deleted.has(attachment.uid));
      const pendingFiles = (this.controlValue('attachments') as unknown[] | null)?.length ?? 0;
      const newLinks = (this.formService.form().get('important_links') as FormArray | null)?.length ?? 0;
      const documents = saved.filter((attachment) => attachment.type === 'file').length + pendingFiles;
      const links = saved.filter((attachment) => attachment.type === 'link').length + newLinks;

      return formatComposerPreviewResources(documents, links);
    });
  }

  private activeGuests(): MeetingRegistrantWithState[] {
    return this.formService.guests().filter((guest) => guest.state !== 'deleted');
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
