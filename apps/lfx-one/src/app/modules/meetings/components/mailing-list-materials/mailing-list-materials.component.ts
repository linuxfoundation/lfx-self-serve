// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MailingListMaterialRow, MailingListMaterialsSource, MailingListMeetingMaterial, MeetingAttachment } from '@lfx-one/shared/interfaces';
import { toHttpUrl } from '@lfx-one/shared/utils/mailing-list-materials.utils';
import { FileTypeDisplayPipe } from '@pipes/file-type-display.pipe';
import { MeetingService } from '@services/meeting.service';
import { UiAvatarComponent } from '@shared/uikit/avatar/avatar.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';
import { distinctUntilChanged, of, startWith, switchMap } from 'rxjs';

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

  /** How many materials the section is showing, so the host can tell whether the mailing list added anything. */
  public readonly countChange = output<number>();

  private readonly source: Signal<MailingListMaterialsSource | null> = computed(() => {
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
        const request = source.pastMeetingId
          ? this.meetingService.getPastMeetingMailingListMaterials(source.pastMeetingId)
          : this.meetingService.getMeetingMailingListMaterials(source.meetingId!, source.occurrenceId);
        // Start each lookup empty so the previous date's files are not shown under a newly selected date.
        return request.pipe(startWith([] as MailingListMeetingMaterial[]));
      })
    ),
    { initialValue: [] as MailingListMeetingMaterial[] }
  );

  /** The materials with their icons resolved once per change instead of on every template evaluation. */
  protected readonly rows: Signal<MailingListMaterialRow[]> = computed(() =>
    this.materials().map((material) => ({
      ...material,
      icon: material.type === 'link' ? 'fa-light fa-link' : this.fileType.transform({ name: material.name } as MeetingAttachment).icon,
    }))
  );

  public constructor() {
    effect(() => this.countChange.emit(this.rows().length));
  }

  protected open(url: string): void {
    // The server already limits links to http(s); this keeps any other scheme from reaching window.open.
    const safeUrl = toHttpUrl(url);
    if (safeUrl) {
      window.open(safeUrl, '_blank', 'noopener,noreferrer');
    }
  }
}
