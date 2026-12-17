// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MailingListMeetingMaterial, MeetingAttachment } from '@lfx-one/shared/interfaces';
import { FileTypeDisplayPipe } from '@pipes/file-type-display.pipe';
import { MeetingService } from '@services/meeting.service';
import { UiAvatarComponent } from '@shared/uikit/avatar/avatar.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';
import { distinctUntilChanged, of, switchMap } from 'rxjs';

/** What the section reads: a past meeting, or one occurrence of a scheduled meeting. */
interface MaterialsSource {
  pastMeetingId?: string;
  meetingId?: string;
  occurrenceId?: string;
}

/**
 * Files emailed to a governing board's mailing lists that belong to one meeting occurrence.
 * @description A read-only view of the mailing list's own documents, not a copy: nothing here can be edited, and it is
 * hidden whole while loading, when nothing arrived for the occurrence, when the meeting has no governing board, and
 * when the feature is off, so it never leaves an empty heading behind.
 */
@Component({
  selector: 'lfx-mailing-list-materials',
  imports: [DatePipe, UiAvatarComponent, UiButtonComponent, UiTooltipDirective],
  templateUrl: './mailing-list-materials.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-[8px]' },
})
export class MailingListMaterialsComponent {
  private readonly meetingService = inject(MeetingService);
  private readonly fileType = new FileTypeDisplayPipe();

  /** Past meeting resource id; when set it takes precedence over the meeting inputs. */
  public readonly pastMeetingId = input<string | null | undefined>();
  /** Scheduled meeting (series) id. */
  public readonly meetingId = input<string | null | undefined>();
  /** Occurrence of the scheduled meeting; omitted, the next upcoming one. */
  public readonly occurrenceId = input<string | null | undefined>();

  private readonly source: Signal<MaterialsSource | null> = computed(() => {
    const pastMeetingId = this.pastMeetingId();
    if (pastMeetingId) return { pastMeetingId };
    const meetingId = this.meetingId();
    return meetingId ? { meetingId, occurrenceId: this.occurrenceId() ?? undefined } : null;
  });

  protected readonly materials: Signal<MailingListMeetingMaterial[]> = toSignal(
    toObservable(this.source).pipe(
      distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
      switchMap((source) => {
        if (!source) return of([] as MailingListMeetingMaterial[]);
        return source.pastMeetingId
          ? this.meetingService.getPastMeetingMailingListMaterials(source.pastMeetingId)
          : this.meetingService.getMeetingMailingListMaterials(source.meetingId!, source.occurrenceId);
      })
    ),
    { initialValue: [] as MailingListMeetingMaterial[] }
  );

  protected icon(material: MailingListMeetingMaterial): string {
    return material.type === 'link' ? 'fa-light fa-link' : this.fileType.transform({ name: material.name } as MeetingAttachment).icon;
  }

  protected open(url: string): void {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}
