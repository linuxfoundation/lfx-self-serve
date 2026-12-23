// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Signal } from '@angular/core';

/** What an `lfx-ui-switch-option` offers its switch, so the switch can list it as a select option without importing it. */
export abstract class UiSwitchOptionRef {
  public abstract readonly value: Signal<string>;
  public abstract readonly label: Signal<string>;
  public abstract readonly icon: Signal<string>;
  /** The label the collapsed select shows, with the count in brackets. */
  public abstract readonly selectLabel: Signal<string>;
  public abstract readonly disabled: Signal<boolean>;
}
