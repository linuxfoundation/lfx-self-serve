// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, model } from '@angular/core';
import { ButtonComponent } from '@components/button/button.component';
import {
  GOOGLE_ADS_LEAD_FORM_CALL_TO_ACTIONS,
  GOOGLE_ADS_LEAD_FORM_FIELD_OPTIONS,
  GOOGLE_ADS_LEAD_FORM_INTENTS,
  GOOGLE_ADS_LEAD_FORM_LIMITS,
  GOOGLE_ADS_LEAD_FORM_POST_SUBMIT_CALL_TO_ACTIONS,
  GOOGLE_ADS_LEAD_FORM_SPLIT_NAME_FIELDS,
} from '@lfx-one/shared/constants';
import type { CampaignGoogleLeadForm } from '@lfx-one/shared/interfaces';
import { googleLeadFormIssue, newGoogleLeadForm, normalizeGoogleLeadForm } from '@lfx-one/shared/utils';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { UiTextareaComponent } from '@shared/uikit/textarea/textarea.component';

/**
 * The Google Search lead form editor on the Implement tab (#7420): at most one form per campaign, as
 * campaign-service links one. The tab owns the form (`leadForm`, `null` for none), its draft, the
 * Search-only gate, and holding Create; the rules are `campaign-google-lead-form.utils.ts`, the same
 * judge the BFF refuses by. The optional background image is not offered: campaign-service does not
 * send it yet, so Google shows its default background.
 */
@Component({
  selector: 'lfx-campaign-google-lead-form-editor',
  imports: [ButtonComponent, UiCheckboxComponent, UiInputComponent, UiOptionComponent, UiSelectComponent, UiTextareaComponent],
  templateUrl: './campaign-google-lead-form-editor.component.html',
})
export class CampaignGoogleLeadFormEditorComponent {
  public readonly leadForm = model.required<CampaignGoogleLeadForm | null>();

  protected readonly limits = GOOGLE_ADS_LEAD_FORM_LIMITS;
  protected readonly callToActions = GOOGLE_ADS_LEAD_FORM_CALL_TO_ACTIONS;
  protected readonly postSubmitCallToActions = [{ value: '', label: "Google's default" }, ...GOOGLE_ADS_LEAD_FORM_POST_SUBMIT_CALL_TO_ACTIONS];
  protected readonly intents = [{ value: '', label: "Google's default" }, ...GOOGLE_ADS_LEAD_FORM_INTENTS];

  /** The first refusal for the form and the field it is about, or `null`; the tab holds Create on the same judge. */
  private readonly issue = computed(() => {
    const form = this.leadForm();
    return form ? googleLeadFormIssue(normalizeGoogleLeadForm(form)) : null;
  });

  /** The refusal keyed by its field, so that box shows it and is marked invalid. */
  protected readonly errors = computed<Partial<Record<keyof CampaignGoogleLeadForm, string>>>(() => {
    const found = this.issue();
    return found ? { [found.field]: found.message } : {};
  });

  /** Each offered question with whether the form asks it, for the checkboxes. */
  protected readonly fieldRows = computed(() => {
    const picked = this.leadForm()?.fields ?? [];
    return GOOGLE_ADS_LEAD_FORM_FIELD_OPTIONS.map((option) => ({ ...option, checked: picked.includes(option.value) }));
  });

  /** Characters typed per box, as `[...text].length` counts runes, for the counters. */
  protected readonly lengths = computed(() => {
    const form = this.leadForm();
    const count = (text: string | undefined): number => [...(text ?? '')].length;
    return {
      businessName: count(form?.businessName),
      headline: count(form?.headline),
      description: count(form?.description),
      callToActionDescription: count(form?.callToActionDescription),
      postSubmitHeadline: count(form?.postSubmitHeadline),
      postSubmitDescription: count(form?.postSubmitDescription),
    };
  });

  protected add(): void {
    if (this.leadForm() === null) this.leadForm.set(newGoogleLeadForm());
  }

  protected remove(): void {
    this.leadForm.set(null);
  }

  /** Writes one text box or picker; a cleared picker (`null`) is stored blank, which the payload omits. */
  protected set(field: Exclude<keyof CampaignGoogleLeadForm, 'fields'>, value: string | null): void {
    this.patch({ [field]: value ?? '' });
  }

  /**
   * Ticks or unticks a question, keeping the offered order so the form reads the same every time.
   * Google refuses First name or Last name beside Full name, so ticking one side unticks the other.
   */
  protected toggleField(value: string, checked: boolean): void {
    const form = this.leadForm();
    if (!form) return;
    const picked = new Set(form.fields);
    if (checked) {
      picked.add(value);
      if (value === 'FULL_NAME') GOOGLE_ADS_LEAD_FORM_SPLIT_NAME_FIELDS.forEach((name) => picked.delete(name));
      if (GOOGLE_ADS_LEAD_FORM_SPLIT_NAME_FIELDS.includes(value)) picked.delete('FULL_NAME');
    } else picked.delete(value);
    this.patch({ fields: GOOGLE_ADS_LEAD_FORM_FIELD_OPTIONS.map((option) => option.value).filter((name) => picked.has(name)) });
  }

  private patch(change: Partial<CampaignGoogleLeadForm>): void {
    const form = this.leadForm();
    if (form) this.leadForm.set({ ...form, ...change });
  }
}
