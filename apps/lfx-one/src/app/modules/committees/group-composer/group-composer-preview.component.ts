// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, Signal } from '@angular/core';
import { GROUP_JOIN_MODE_CHOICES } from '@lfx-one/shared/constants';
import type { GroupComposerChoice, GroupTypeOption, JoinMode } from '@lfx-one/shared/interfaces';
import { getChatPlatformIcon } from '@lfx-one/shared/utils';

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
  /** Whether Settings has been reached, which sets the join mode, visibility, voting, chat and mailing list rows. */
  public readonly settingsVisited = input(false);
  public readonly joinMode = input<JoinMode>('invite_only');
  public readonly isPublic = input(false);
  public readonly voting = input(false);
  /** Chat channel URL; empty hides the row. */
  public readonly chat = input('');
  /** Number of staged mailing lists. */
  public readonly mailingLists = input(0);

  protected readonly joinModeChoice: Signal<GroupComposerChoice<JoinMode>> = computed(
    () => GROUP_JOIN_MODE_CHOICES.find((choice) => choice.value === this.joinMode()) ?? GROUP_JOIN_MODE_CHOICES[1]
  );
  protected readonly chatIcon: Signal<string> = computed(() => getChatPlatformIcon(this.chat()));
  protected readonly chatLabel: Signal<string> = computed(() =>
    this.chat()
      .trim()
      .replace(/^https?:\/\//i, '')
  );
  protected readonly mailingListLabel: Signal<string> = computed(() => `${this.mailingLists()} mailing list${this.mailingLists() === 1 ? '' : 's'}`);
}
