// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { nameDynamicDialog } from '@shared/utils/name-dynamic-dialog';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';

import { OverviewEventDialogComponent } from './overview-event-dialog.component';

import type { HealthMetricsOverviewEventDialogData } from '@lfx-one/shared/interfaces';

/**
 * The design's event dialog, from the Overview's events card or the Events tab's past events: no PrimeNG header, as the
 * body draws its own, and anchored to the top so switching tabs never moves it.
 */
export function openOverviewEventDialog(dialogService: DialogService, data: HealthMetricsOverviewEventDialogData): void {
  const ref = dialogService.open(OverviewEventDialogComponent, {
    showHeader: false,
    width: 'min(1040px, calc(100vw - 32px))',
    position: 'top',
    // The design's inset from the top, and a height that leaves the same below.
    style: { marginTop: 'min(48px, 6vh)', maxHeight: 'calc(100vh - 2 * min(48px, 6vh))' },
    // The phone inset lives on this class in the global styles; the content is a column the dialog body scrolls inside.
    styleClass: 'hm-event-dialog',
    contentStyle: { display: 'flex', flexDirection: 'column', flex: '1 1 auto', minHeight: '0', padding: '0', overflow: 'hidden' },
    modal: true,
    draggable: false,
    resizable: false,
    dismissableMask: true,
    closeOnEscape: true,
    // The dialog focuses its own title; PrimeNG would put focus, and a ring, on the close button.
    focusOnShow: false,
    data,
  }) as DynamicDialogRef;
  nameDynamicDialog(dialogService, ref, OverviewEventDialogComponent.headingId);
}
