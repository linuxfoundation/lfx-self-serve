// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MeetingExportFormatOption } from '@lfx-one/shared/interfaces';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiMenuGroupComponent } from '@shared/uikit/menu/menu-group.component';
import { UiMenuItemComponent } from '@shared/uikit/menu/menu-item.component';
import { UiMenuComponent } from '@shared/uikit/menu/menu.component';

/** Download icon button of a meetings dialog header, opening a "Download as" menu with one item per format. */
@Component({
  selector: 'lfx-meeting-download-menu',
  imports: [UiButtonComponent, UiMenuComponent, UiMenuGroupComponent, UiMenuItemComponent],
  templateUrl: './meeting-download-menu.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
})
export class MeetingDownloadMenuComponent {
  /** Menu items, in order. */
  public readonly formats = input.required<readonly MeetingExportFormatOption[]>();
  /** While a file is being generated: the button shows a spinner and takes no clicks. */
  public readonly busy = input(false);
  /** The chosen format. */
  public readonly selected = output<MeetingExportFormatOption>();
}
