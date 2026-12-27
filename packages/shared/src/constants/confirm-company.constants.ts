// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** "Not now" hides the dashboard's "Confirm your name and company" card for this long (#7801). */
export const CONFIRM_COMPANY_SNOOZE_MS = 30 * 24 * 60 * 60 * 1000;

/** Browser storage key prefix; the username follows, so two people on one browser keep their own choice. */
export const CONFIRM_COMPANY_STORAGE_PREFIX = 'lfx_confirm_company:';

export const CONFIRM_COMPANY_COPY = {
  title: 'Confirm your name and company',
  subtitle: 'We have no current company for you. Saving adds it to your work history.',
  firstName: 'First name',
  lastName: 'Last name',
  company: 'Company',
  companyPlaceholder: 'Search companies...',
  companyError: 'Select a company from the search results, or choose "I want to create" and provide a website.',
  individual: 'Individual / no company',
  jobTitle: 'Job title',
  startDate: 'Start date',
  startMonth: 'Start month',
  startYear: 'Start year',
  futureDate: 'The start date cannot be in the future.',
  save: 'Save',
  notNow: 'Not now',
  never: "Don't ask again",
  saved: 'Thanks, your details are saved.',
  saveFailed: "Couldn't save your company. Try again.",
  nameFailed: "Your company is saved, but your name wasn't. Update it on your profile.",
  nameFailedIndividual: "Your name wasn't saved. Try again.",
} as const;
