// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GOOGLE_ADS_ENUM_NAME_PATTERN,
  GOOGLE_ADS_MAX_FINAL_URL_BYTES,
  googleAdsEchoed,
  googleAdsTrimSpace,
  isGoogleAdsServableUrl,
} from '../constants/campaign.constants';
import { GOOGLE_ADS_LEAD_FORM_LIMITS } from '../constants/campaign-google-lead-form.constants';
import type { CampaignGoogleLeadForm } from '../interfaces/campaign.interface';
import { utf8ByteLength } from './string.utils';

/**
 * The Google Search lead form asset (#7420): the client-side mirror of campaign-service's
 * `validateLeadFormExtensions` (`internal/platform/googleads/assets_leadform.go`), which runs before
 * the budget mutate. ONE copy for both tiers, as `campaign-google-assets.utils` is: the Implement
 * tab's editor and the BFF's dispatch refusal judge the same accept set.
 *
 * Upstream links ONE lead form per campaign, on Search only (`validateAssetPlan` refuses it on every
 * other channel). The optional background image is a known campaign-service gap (it carries bytes),
 * so it is not part of this shape.
 */

/** A new lead form for the editor: the required boxes empty, the button and the two usual questions picked. */
export function newGoogleLeadForm(): CampaignGoogleLeadForm {
  return {
    businessName: '',
    headline: '',
    description: '',
    callToActionType: 'SIGN_UP',
    callToActionDescription: '',
    privacyPolicyUrl: '',
    fields: ['FULL_NAME', 'EMAIL'],
  };
}

/**
 * A lead form as upstream normalises it before judging it: every string trimmed with Go's
 * `strings.TrimSpace` ({@link googleAdsTrimSpace}), each optional field OMITTED when blank (the wire is
 * `omitempty` there, and an empty string is not "unset" to Google). The field list keeps its order
 * and its blanks, so a blank question is refused by name rather than dropped.
 */
export function normalizeGoogleLeadForm(form: CampaignGoogleLeadForm): CampaignGoogleLeadForm {
  const out: CampaignGoogleLeadForm = {
    businessName: googleAdsTrimSpace(form.businessName ?? ''),
    headline: googleAdsTrimSpace(form.headline ?? ''),
    description: googleAdsTrimSpace(form.description ?? ''),
    callToActionType: googleAdsTrimSpace(form.callToActionType ?? ''),
    callToActionDescription: googleAdsTrimSpace(form.callToActionDescription ?? ''),
    privacyPolicyUrl: googleAdsTrimSpace(form.privacyPolicyUrl ?? ''),
    fields: (form.fields ?? []).map((field) => googleAdsTrimSpace(field ?? '')),
  };
  for (const name of ['postSubmitHeadline', 'postSubmitDescription', 'postSubmitCallToActionType', 'desiredIntent', 'customDisclosure'] as const) {
    const value = googleAdsTrimSpace(form[name] ?? '');
    if (value !== '') out[name] = value;
  }
  return out;
}

/**
 * Why upstream would refuse this lead form, as a sentence, or `null` when it would accept it.
 * `form` must already be {@link normalizeGoogleLeadForm}'s output. The checks run in
 * `validateLeadFormExtensions`' order, so the first refusal here is the one upstream would give:
 * business name, headline, description and button text (required, rune limits); the button type;
 * the privacy policy URL (required, servable, byte limit, NOT tagged); the questions (at least one,
 * the payload bound, each an enum name, no repeats); the thank-you screen's headline and description
 * (both or neither, rune limits); its button and the intent (enum names); the disclosure (rune limit).
 */
export function googleLeadFormRefusal(form: CampaignGoogleLeadForm): string | null {
  const limits = GOOGLE_ADS_LEAD_FORM_LIMITS;
  const text =
    requiredText('business name', form.businessName, limits.businessName) ??
    requiredText('headline', form.headline, limits.headline) ??
    requiredText('description', form.description, limits.description) ??
    requiredText('button text', form.callToActionDescription, limits.callToActionDescription);
  if (text) return text;

  if (form.callToActionType === '') return 'Pick the button, such as Sign up — Google needs it.';
  if (!GOOGLE_ADS_ENUM_NAME_PATTERN.test(form.callToActionType)) {
    return `The button ${googleAdsEchoed(form.callToActionType)} is not a button name — Google spells these in upper case with underscores, such as SIGN_UP.`;
  }

  if (form.privacyPolicyUrl === '') return 'Enter the privacy policy URL — Google requires one on a form that collects personal details.';
  if (!isGoogleAdsServableUrl(form.privacyPolicyUrl)) {
    return 'The privacy policy URL must be a full http:// or https:// URL with a hostname, no embedded credentials, no semicolons in the query and no stray % signs.';
  }
  const bytes = utf8ByteLength(form.privacyPolicyUrl);
  if (bytes > GOOGLE_ADS_MAX_FINAL_URL_BYTES) return `The privacy policy URL is ${bytes} bytes — Google's limit is ${GOOGLE_ADS_MAX_FINAL_URL_BYTES}.`;

  if (form.fields.length === 0) return 'Pick at least one question — a form that asks for nothing cannot collect a lead, and Google refuses it.';
  if (form.fields.length > limits.fields) return `The form asks ${form.fields.length} questions — at most ${limits.fields} can be sent.`;
  const seen = new Set<string>();
  for (const [index, field] of form.fields.entries()) {
    if (field === '') return `Question ${index + 1} is empty.`;
    if (!GOOGLE_ADS_ENUM_NAME_PATTERN.test(field)) {
      return `The question ${googleAdsEchoed(field)} is not a question name — Google spells these in upper case with underscores, such as FULL_NAME.`;
    }
    if (seen.has(field)) return `The form asks for ${googleAdsEchoed(field)} twice — Google shows one box per question.`;
    seen.add(field);
  }

  const postHeadline = form.postSubmitHeadline ?? '';
  const postDescription = form.postSubmitDescription ?? '';
  if ((postHeadline === '') !== (postDescription === '')) {
    return 'Fill in both the thank-you headline and the thank-you description, or neither — one without the other leaves a half-written thank-you screen.';
  }
  if (postHeadline !== '') {
    const post =
      runeLimit('thank-you headline', postHeadline, limits.postSubmitHeadline) ??
      runeLimit('thank-you description', postDescription, limits.postSubmitDescription);
    if (post) return post;
  }
  const postCta = form.postSubmitCallToActionType ?? '';
  if (postCta !== '' && !GOOGLE_ADS_ENUM_NAME_PATTERN.test(postCta)) {
    return `The thank-you button ${googleAdsEchoed(postCta)} is not a button name — Google spells these in upper case with underscores, such as VISIT_SITE.`;
  }
  const intent = form.desiredIntent ?? '';
  if (intent !== '' && !GOOGLE_ADS_ENUM_NAME_PATTERN.test(intent)) {
    return `The lead goal ${googleAdsEchoed(intent)} is not an intent name — Google spells these in upper case with underscores, such as LOW_INTENT.`;
  }
  const disclosure = form.customDisclosure ?? '';
  if (disclosure !== '') return runeLimit('custom disclosure', disclosure, limits.customDisclosure);
  return null;
}

/** A required text box: blank is refused, then the rune limit. */
function requiredText(label: string, value: string, max: number): string | null {
  if (value === '') return `Enter the ${label}.`;
  return runeLimit(label, value, max);
}

/** Runes, as Go's `utf8.RuneCountInString` counts them, so an emoji is one character as upstream sees it. */
function runeLimit(label: string, value: string, max: number): string | null {
  const runes = [...value].length;
  if (runes > max) return `The ${label} is ${runes} characters — the limit is ${max}.`;
  return null;
}
