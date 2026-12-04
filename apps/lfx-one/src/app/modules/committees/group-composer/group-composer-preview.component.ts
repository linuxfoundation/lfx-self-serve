// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input } from '@angular/core';
import type { GroupTypeOption } from '@lfx-one/shared/interfaces';

/** Right column of the Create Group composer: the group as entered so far, each detail held back until its step is reached. */
@Component({
  selector: 'lfx-group-composer-preview',
  templateUrl: './group-composer-preview.component.html',
})
export class GroupComposerPreviewComponent {
  public readonly type = input<GroupTypeOption | null>(null);
  public readonly name = input('');
  public readonly description = input('');
  /** Name of the chosen parent group; empty for a top-level group. */
  public readonly parent = input('');
  /** Whether Basic information has been reached, which sets the parent row. */
  public readonly basicVisited = input(false);
}
