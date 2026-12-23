// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { _IdGenerator } from '@angular/cdk/a11y';
import { Component, inject, input } from '@angular/core';

/**
 * One card of an Account & Settings page (#6067): an optional logo before the title (`[accountCardLeading]`), a 16px title with an
 * optional badge beside it (`[accountCardTitleSuffix]`), an optional subtitle (plain, or with markup through `[accountCardSubtitle]`),
 * a right-hand slot for the card's action (`[accountCardActions]`), then its content.
 */
@Component({
  selector: 'lfx-account-card',
  templateUrl: './account-card.component.html',
  // At 640px and below the cards become plain sections, split by a hairline with 32px above (the page's gap) and below: between two
  // cards, or before a card that opens the element right after one, such as the Developer settings tokens section.
  host: {
    class:
      'block max-[640px]:[lfx-account-card+&]:border-t max-[640px]:[lfx-account-card+&]:border-ui-neutral-alpha-200 max-[640px]:[lfx-account-card+&]:pt-[32px] max-[640px]:[lfx-account-card+*>&:first-child]:border-t max-[640px]:[lfx-account-card+*>&:first-child]:border-ui-neutral-alpha-200 max-[640px]:[lfx-account-card+*>&:first-child]:pt-[32px]',
  },
})
export class AccountCardComponent {
  public readonly heading = input.required<string>();
  public readonly subtitle = input<string>('');
  /** Prefix for the card's test ids, e.g. `account-personal-info`. */
  public readonly testId = input<string>('account-card');

  protected readonly headingId = inject(_IdGenerator).getId('lfx-account-card-heading-');
}
