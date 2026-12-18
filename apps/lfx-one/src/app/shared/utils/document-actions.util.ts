// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { SummaryModalComponent } from '@components/summary-modal/summary-modal.component';
import { MyDocumentItem } from '@lfx-one/shared/interfaces';
import { DialogService } from 'primeng/dynamicdialog';

/** Opens a document's http(s) URL in a new tab; anything else is ignored. */
export function openDocumentUrl(doc: MyDocumentItem): void {
  if (!doc.url) return;
  try {
    const url = new URL(doc.url);
    if (['http:', 'https:'].includes(url.protocol)) {
      window.open(doc.url, '_blank', 'noopener,noreferrer');
    }
  } catch {
    // Invalid URL — silently ignore
  }
}

/** Downloads a document through the BFF, or through the download proxy for a bare URL. */
export function downloadDocument(doc: MyDocumentItem): void {
  // BFF URL: let server Content-Disposition control the filename.
  const useBffDownload = !!doc.downloadUrl;
  const targetUrl =
    doc.downloadUrl ?? (doc.url ? `/api/documents/download?url=${encodeURIComponent(doc.url)}&filename=${encodeURIComponent(doc.name || 'download')}` : null);
  if (!targetUrl) return;
  const a = document.createElement('a');
  a.href = targetUrl;
  // Proxy path falls back to display name — original filename may not be recoverable.
  if (!useBffDownload) {
    a.download = doc.name || 'download';
  }
  a.click();
}

/** Opens a meeting summary document read-only. */
export function previewDocumentSummary(dialogService: DialogService, doc: MyDocumentItem): void {
  dialogService.open(SummaryModalComponent, {
    width: '700px',
    modal: true,
    draggable: false,
    resizable: false,
    data: {
      summaryUid: doc.summaryUid,
      pastMeetingUid: doc.groupOrMeetingUid,
      meetingTitle: doc.groupOrMeetingName,
      summaryContent: doc.summaryContent ?? '',
      approved: false,
      readOnly: true,
    },
  });
}
