// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, input, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { SelectComponent } from '@components/select/select.component';
import {
  DEFAULT_ORG_SCOPE,
  ORG_SCOPE_LABEL,
  ORG_SCOPE_ROLL_UP_ALL_TOOLTIP,
  ORG_SCOPE_ROLL_UP_INSIGHTS_TOOLTIP,
  ORG_SCOPE_ROLL_UP_UNAVAILABLE_NOTE,
  ORG_SCOPE_UNAVAILABLE_NOTE,
} from '@lfx-one/shared/constants';
import type { OrgLensOrgScope, OrgScopeFilter, OrgScopeOption } from '@lfx-one/shared/interfaces';
import { orgScopeOptions, orgScopeTooltip, parseOrgScopeFilter } from '@lfx-one/shared/utils';
import { OrgLensOrgScopeService } from '@services/org-lens-org-scope.service';
import { TooltipModule } from 'primeng/tooltip';
import { map, of, startWith, switchMap } from 'rxjs';

/**
 * The Organization scope picker (lfx-self-serve-ops#1219) on People → Contributors and All Employees, Code Contributions,
 * Projects and Project Detail (the Overview has none and always counts the default scope), bound to
 * the page's `orgScope` control: Insights organization (default) or All related organizations (N). Its tooltip says what
 * the picked option counts, naming the account's Insights organization. An account with no Insights organization gets a
 * disabled select showing All related organizations, the same size as the enabled one, with a focusable info button in
 * place of its chevron whose tooltip and label carry the note; the page's control is left alone, since the BFF serves
 * that account All related organizations whatever is asked.
 */
@Component({
  selector: 'lfx-org-scope-select',
  imports: [SelectComponent, TooltipModule],
  templateUrl: './org-scope-select.component.html',
})
export class OrgScopeSelectComponent {
  private readonly orgScopeService = inject(OrgLensOrgScopeService);

  public readonly form = input.required<FormGroup>();
  public readonly control = input<string>('orgScope');
  public readonly dataTest = input<string>('org-scope-filter');
  /** A page where the pick changes only some columns says which, after the tooltip (e.g. `ORG_SCOPE_CODE_ONLY_NOTE`). */
  public readonly note = input<string | null>(null);
  /**
   * The scope a family roll-up page read itself (the whole family, or its picked company), which the service's `current`
   * never holds for a roll-up. Left unset, the picker follows the selected account's `current`.
   */
  public readonly scope = input<OrgLensOrgScope | null | undefined>(undefined);
  /** The scope covers several companies of a family roll-up, so the tooltip and the unavailable note speak of each company. */
  public readonly rollUp = input<boolean>(false);

  protected readonly label = ORG_SCOPE_LABEL;
  protected readonly unavailableNote = computed(() => (this.rollUp() ? ORG_SCOPE_ROLL_UP_UNAVAILABLE_NOTE : ORG_SCOPE_UNAVAILABLE_NOTE));
  protected readonly fallbackForm = new FormGroup({ orgScope: new FormControl<OrgScopeFilter>({ value: 'all', disabled: true }, { nonNullable: true }) });

  private readonly info: Signal<OrgLensOrgScope | null> = computed(() => {
    const scope = this.scope();
    return scope === undefined ? this.orgScopeService.current() : scope;
  });
  protected readonly unavailable = computed(() => this.info()?.hasInsightsOrg === false);
  protected readonly options: Signal<OrgScopeOption[]> = computed(() => orgScopeOptions(this.info()));

  private readonly value: Signal<OrgScopeFilter> = this.initValue();

  protected readonly tooltip: Signal<string> = computed(() => this.initTooltip());

  public constructor() {
    // A page visit after a failed metadata read asks again, so the picker recovers its name, count and availability.
    this.orgScopeService.retryFailedRead();
  }

  /** The page control's value, following a swapped `form` or `control` input. */
  private initValue(): Signal<OrgScopeFilter> {
    return toSignal(
      toObservable(computed(() => this.form().get(this.control()))).pipe(
        switchMap((control) => (control ? control.valueChanges.pipe(startWith(control.value)) : of(DEFAULT_ORG_SCOPE))),
        map((value) => parseOrgScopeFilter(value) ?? DEFAULT_ORG_SCOPE)
      ),
      { initialValue: DEFAULT_ORG_SCOPE }
    );
  }

  private initTooltip(): string {
    const scope = this.unavailable() ? 'all' : this.value();
    const rollUpText = scope === 'all' ? ORG_SCOPE_ROLL_UP_ALL_TOOLTIP : ORG_SCOPE_ROLL_UP_INSIGHTS_TOOLTIP;
    const text = this.rollUp() ? rollUpText : orgScopeTooltip(scope, this.info());
    const note = this.note();
    return note ? `${text} ${note}` : text;
  }
}
