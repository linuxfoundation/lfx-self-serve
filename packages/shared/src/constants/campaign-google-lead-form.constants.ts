// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * The Google Search lead form asset's limits and pickers (#7420), mirroring campaign-service's
 * `internal/platform/googleads/assets_leadform.go`. The rules are `campaign-google-lead-form.utils.ts`.
 */

/** Google links one lead form per campaign (`maxLeadFormExtensions`). */
export const GOOGLE_ADS_MAX_LEAD_FORMS = 1;

/** Google's per-field limits, in runes, as `assets_leadform.go` counts them. */
export const GOOGLE_ADS_LEAD_FORM_LIMITS = {
  businessName: 25,
  headline: 30,
  description: 200,
  callToActionDescription: 30,
  postSubmitHeadline: 25,
  postSubmitDescription: 200,
  customDisclosure: 200,
  /** A payload bound upstream sets far above anything Google accepts (`maxLeadFormFields`). */
  fields: 64,
} as const;

/**
 * The questions the editor offers, as Google's `LeadFormFieldUserInputType` names. A curated subset
 * for event and course leads; upstream checks the shape only, so this list is the editor's choice.
 */
export const GOOGLE_ADS_LEAD_FORM_FIELD_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'FULL_NAME', label: 'Full name' },
  { value: 'FIRST_NAME', label: 'First name' },
  { value: 'LAST_NAME', label: 'Last name' },
  { value: 'EMAIL', label: 'Email' },
  { value: 'WORK_EMAIL', label: 'Work email' },
  { value: 'PHONE_NUMBER', label: 'Phone number' },
  { value: 'COMPANY_NAME', label: 'Company name' },
  { value: 'JOB_TITLE', label: 'Job title' },
  { value: 'COUNTRY', label: 'Country' },
  { value: 'CITY', label: 'City' },
  { value: 'POSTAL_CODE', label: 'Postal code' },
];

/** The questions Google refuses beside FULL_NAME (`LeadFormFieldUserInputType`): ask the full name or its two parts. */
export const GOOGLE_ADS_LEAD_FORM_SPLIT_NAME_FIELDS: readonly string[] = ['FIRST_NAME', 'LAST_NAME'];

/** The form's button, as Google's `LeadFormCallToActionType` names. */
export const GOOGLE_ADS_LEAD_FORM_CALL_TO_ACTIONS: readonly { value: string; label: string }[] = [
  { value: 'SIGN_UP', label: 'Sign up' },
  { value: 'REGISTER', label: 'Register' },
  { value: 'LEARN_MORE', label: 'Learn more' },
  { value: 'GET_INFO', label: 'Get info' },
  { value: 'SUBSCRIBE', label: 'Subscribe' },
  { value: 'DOWNLOAD', label: 'Download' },
  { value: 'JOIN_NOW', label: 'Join now' },
  { value: 'GET_STARTED', label: 'Get started' },
  { value: 'CONTACT_US', label: 'Contact us' },
  { value: 'APPLY_NOW', label: 'Apply now' },
  { value: 'BOOK_NOW', label: 'Book now' },
  { value: 'REQUEST_DEMO', label: 'Request demo' },
];

/** The thank-you screen's button, as Google's `LeadFormPostSubmitCallToActionType` names. */
export const GOOGLE_ADS_LEAD_FORM_POST_SUBMIT_CALL_TO_ACTIONS: readonly { value: string; label: string }[] = [
  { value: 'VISIT_SITE', label: 'Visit site' },
  { value: 'LEARN_MORE', label: 'Learn more' },
  { value: 'DOWNLOAD', label: 'Download' },
];

/** Google's `LeadFormDesiredIntent` names: optimise for more leads, or for more qualified ones. */
export const GOOGLE_ADS_LEAD_FORM_INTENTS: readonly { value: string; label: string }[] = [
  { value: 'LOW_INTENT', label: 'More leads' },
  { value: 'HIGH_INTENT', label: 'More qualified leads' },
];
