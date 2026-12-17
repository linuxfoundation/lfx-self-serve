// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgClass } from '@angular/common';
import { Component, computed, inject, Signal } from '@angular/core';
import { ButtonComponent } from '@components/button/button.component';
import { MarkdownRendererComponent } from '@components/markdown-renderer/markdown-renderer.component';
import { PastMeetingArtifactDeletedResult, PastMeetingSummary, SummarySection } from '@lfx-one/shared';
import { PastMeetingArtifactDeleteService } from '@services/past-meeting-artifact-delete.service';
import { ConfirmationService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';

@Component({
  selector: 'lfx-meeting-summary-modal',
  imports: [NgClass, MarkdownRendererComponent, ButtonComponent, ConfirmDialogModule],
  // Own confirmation, rendered by this dialog's <p-confirmDialog>, so it shows over the dialog wherever it was opened from.
  providers: [ConfirmationService],
  templateUrl: './meeting-summary-modal.component.html',
})
export class MeetingSummaryModalComponent {
  private readonly dialogConfig = inject(DynamicDialogConfig);
  private readonly dialogRef = inject(DynamicDialogRef);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly artifactDelete = inject(PastMeetingArtifactDeleteService);

  public readonly summary: PastMeetingSummary = this.dialogConfig.data.summary;
  public readonly hasTitle: boolean = !!this.summary.summary_data?.title;
  // Use || (not ??) so an empty edited_content ('' — never edited) falls back to the
  // original content. With ??, an approved-but-unedited summary rendered blank.
  public readonly content: string = this.summary.summary_data?.edited_content || this.summary.summary_data?.content || '';
  public readonly approved: boolean = this.summary.approved || false;
  public readonly sections: SummarySection[] = this.parseSections(this.content);
  public readonly isStructured: boolean = this.sections.length > 0;
  private readonly pastMeetingUid = (this.dialogConfig.data.pastMeetingUid as string | undefined) ?? '';
  // Only the meeting organizer may delete the summary.
  public readonly canDelete: boolean = !!this.dialogConfig.data.canDelete && !!this.pastMeetingUid && !!this.summary.uid;
  public readonly deleting: Signal<boolean> = computed(() => this.artifactDelete.isDeleting('summary', this.pastMeetingUid));

  public confirmDelete(): void {
    if (!this.canDelete) return;
    this.artifactDelete.confirmDelete(
      this.confirmationService,
      { kind: 'summary', pastMeetingUid: this.pastMeetingUid, summaryUid: this.summary.uid },
      (kind) => this.dialogRef.close({ deleted: kind } satisfies PastMeetingArtifactDeletedResult)
    );
  }

  private parseSections(markdown: string): SummarySection[] {
    const headingRegex = /^## (.+)$/gm;
    const matches = [...markdown.matchAll(headingRegex)];

    if (matches.length === 0) return [];

    const sections: SummarySection[] = [];
    for (let i = 0; i < matches.length; i++) {
      const heading = matches[i][1].trim();
      const startIndex = (matches[i].index ?? 0) + matches[i][0].length;
      const endIndex = i + 1 < matches.length ? (matches[i + 1].index ?? markdown.length) : markdown.length;
      const content = markdown.slice(startIndex, endIndex).trim();

      sections.push({ heading, content, ...this.getSectionStyle(heading) });
    }

    return sections;
  }

  private getSectionStyle(heading: string): { icon: string; borderColor: string; iconColor: string } {
    const lower = heading.toLowerCase();
    if (lower.includes('discussion') || lower.includes('key points')) {
      return { icon: 'fa-light fa-comments', borderColor: 'border-l-blue-400', iconColor: 'text-blue-500' };
    }
    if (lower.includes('decision')) {
      return { icon: 'fa-light fa-gavel', borderColor: 'border-l-emerald-400', iconColor: 'text-emerald-500' };
    }
    if (lower.includes('action')) {
      return { icon: 'fa-light fa-list-check', borderColor: 'border-l-amber-400', iconColor: 'text-amber-500' };
    }
    if (lower.includes('next step')) {
      return { icon: 'fa-light fa-arrow-right', borderColor: 'border-l-purple-400', iconColor: 'text-purple-500' };
    }
    return { icon: 'fa-light fa-bookmark', borderColor: 'border-l-gray-300', iconColor: 'text-gray-500' };
  }
}
