// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GOOGLE_ADS_ENUM_NAME_PATTERN,
  GOOGLE_ADS_MAX_FINAL_URL_BYTES,
  googleAdsDecodedText,
  googleAdsEchoed,
  isGoogleAdsServableUrl,
} from '../constants/campaign.constants';
import { GOOGLE_ADS_LEAD_FORM_LIMITS, GOOGLE_ADS_LEAD_FORM_SPLIT_NAME_FIELDS } from '../constants/campaign-google-lead-form.constants';
import type { CampaignGoogleLeadForm, CampaignGoogleLeadFormIssue } from '../interfaces/campaign.interface';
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
 * A lead form as upstream judges it: every string decoded and trimmed as Go's JSON decoder and
 * `strings.TrimSpace` leave it ({@link googleAdsDecodedText}, so a lone surrogate is U+FFFD here as it is
 * in the BFF), each optional field OMITTED when blank (the wire is `omitempty` there, and an empty string
 * is not "unset" to Google). The field list keeps its order and its blanks, so a blank question is
 * refused by name rather than dropped.
 */
export function normalizeGoogleLeadForm(form: CampaignGoogleLeadForm): CampaignGoogleLeadForm {
  const out: CampaignGoogleLeadForm = {
    businessName: googleAdsDecodedText(form.businessName ?? ''),
    headline: googleAdsDecodedText(form.headline ?? ''),
    description: googleAdsDecodedText(form.description ?? ''),
    callToActionType: googleAdsDecodedText(form.callToActionType ?? ''),
    callToActionDescription: googleAdsDecodedText(form.callToActionDescription ?? ''),
    privacyPolicyUrl: googleAdsDecodedText(form.privacyPolicyUrl ?? ''),
    fields: (form.fields ?? []).map((field) => googleAdsDecodedText(field ?? '')),
  };
  for (const name of ['postSubmitHeadline', 'postSubmitDescription', 'postSubmitCallToActionType', 'desiredIntent', 'customDisclosure'] as const) {
    const value = googleAdsDecodedText(form[name] ?? '');
    if (value !== '') out[name] = value;
  }
  return out;
}

/** Why upstream would refuse this lead form, as a sentence, or `null`. See {@link googleLeadFormIssue}. */
export function googleLeadFormRefusal(form: CampaignGoogleLeadForm): string | null {
  return googleLeadFormIssue(form)?.message ?? null;
}

/**
 * Why upstream would refuse this lead form, with the field the refusal is about (so the editor can
 * mark that box invalid), or `null` when it would accept it. `form` must already be
 * {@link normalizeGoogleLeadForm}'s output. The checks run in `validateLeadFormExtensions`' order, so
 * the first refusal here is the one upstream would give: business name, headline, description and
 * button text (required, rune limits); the button type; the privacy policy URL (required, servable,
 * byte limit measured on the URL Go serialises, NOT tagged); the questions (at least one, the payload
 * bound, each an enum name, no repeats, and Google's rule that First name and Last name cannot sit
 * beside Full name); the thank-you screen's headline and description (both or neither, rune limits);
 * its button and the intent (enum names); the disclosure (rune limit).
 */
export function googleLeadFormIssue(form: CampaignGoogleLeadForm): CampaignGoogleLeadFormIssue | null {
  const limits = GOOGLE_ADS_LEAD_FORM_LIMITS;
  const text =
    requiredText('businessName', 'business name', form.businessName, limits.businessName) ??
    requiredText('headline', 'headline', form.headline, limits.headline) ??
    requiredText('description', 'description', form.description, limits.description) ??
    requiredText('callToActionDescription', 'button text', form.callToActionDescription, limits.callToActionDescription);
  if (text) return text;

  if (form.callToActionType === '') return issue('callToActionType', 'Pick the button, such as Sign up — Google needs it.');
  if (!GOOGLE_ADS_ENUM_NAME_PATTERN.test(form.callToActionType)) {
    return issue(
      'callToActionType',
      `The button ${googleAdsEchoed(form.callToActionType)} is not a button name — Google spells these in upper case with underscores, such as SIGN_UP.`
    );
  }

  if (form.privacyPolicyUrl === '') {
    return issue('privacyPolicyUrl', 'Enter the privacy policy URL — Google requires one on a form that collects personal details.');
  }
  if (!isGoogleAdsServableUrl(form.privacyPolicyUrl)) {
    return issue(
      'privacyPolicyUrl',
      'The privacy policy URL must be a full http:// or https:// URL with a hostname, no embedded credentials, no semicolons in the query and no stray % signs.'
    );
  }
  const bytes = googleAdsGoSerializedUrlBytes(form.privacyPolicyUrl);
  if (bytes > GOOGLE_ADS_MAX_FINAL_URL_BYTES) {
    return issue(
      'privacyPolicyUrl',
      `The privacy policy URL is ${bytes} bytes as sent, with any non-ASCII path character escaped — Google's limit is ${GOOGLE_ADS_MAX_FINAL_URL_BYTES}.`
    );
  }

  if (form.fields.length === 0) {
    return issue('fields', 'Pick at least one question — a form that asks for nothing cannot collect a lead, and Google refuses it.');
  }
  if (form.fields.length > limits.fields) return issue('fields', `The form asks ${form.fields.length} questions — at most ${limits.fields} can be sent.`);
  const seen = new Set<string>();
  for (const [index, field] of form.fields.entries()) {
    if (field === '') return issue('fields', `Question ${index + 1} is empty.`);
    if (!GOOGLE_ADS_ENUM_NAME_PATTERN.test(field)) {
      return issue(
        'fields',
        `The question ${googleAdsEchoed(field)} is not a question name — Google spells these in upper case with underscores, such as FULL_NAME.`
      );
    }
    if (seen.has(field)) return issue('fields', `The form asks for ${googleAdsEchoed(field)} twice — Google shows one box per question.`);
    seen.add(field);
  }
  // Google's own rule (`LeadFormFieldUserInputType`): FIRST_NAME and LAST_NAME cannot be asked with
  // FULL_NAME. campaign-service does not check it, so the asset create would fail after the budget exists.
  if (seen.has('FULL_NAME') && GOOGLE_ADS_LEAD_FORM_SPLIT_NAME_FIELDS.some((name) => seen.has(name))) {
    return issue('fields', 'Ask for Full name, or for First name and Last name — Google does not allow both.');
  }

  const postHeadline = form.postSubmitHeadline ?? '';
  const postDescription = form.postSubmitDescription ?? '';
  if ((postHeadline === '') !== (postDescription === '')) {
    return issue(
      postHeadline === '' ? 'postSubmitHeadline' : 'postSubmitDescription',
      'Fill in both the thank-you headline and the thank-you description, or neither — one without the other leaves a half-written thank-you screen.'
    );
  }
  if (postHeadline !== '') {
    const post =
      runeLimit('postSubmitHeadline', 'thank-you headline', postHeadline, limits.postSubmitHeadline) ??
      runeLimit('postSubmitDescription', 'thank-you description', postDescription, limits.postSubmitDescription);
    if (post) return post;
  }
  const postCta = form.postSubmitCallToActionType ?? '';
  if (postCta !== '' && !GOOGLE_ADS_ENUM_NAME_PATTERN.test(postCta)) {
    return issue(
      'postSubmitCallToActionType',
      `The thank-you button ${googleAdsEchoed(postCta)} is not a button name — Google spells these in upper case with underscores, such as VISIT_SITE.`
    );
  }
  const intent = form.desiredIntent ?? '';
  if (intent !== '' && !GOOGLE_ADS_ENUM_NAME_PATTERN.test(intent)) {
    return issue(
      'desiredIntent',
      `The lead goal ${googleAdsEchoed(intent)} is not an intent name — Google spells these in upper case with underscores, such as LOW_INTENT.`
    );
  }
  const disclosure = form.customDisclosure ?? '';
  if (disclosure !== '') return runeLimit('customDisclosure', 'custom disclosure', disclosure, limits.customDisclosure);
  return null;
}

/**
 * The byte length of `trimmedUrl` as Go's `(*url.URL).String()` writes it, which is what
 * campaign-service measures the privacy policy URL by (`len(policy.String())`). Go keeps the query as
 * typed, but re-escapes the host, and the path and fragment unless they are already validly escaped
 * ASCII, so a non-ASCII character there grows to `%XX` per UTF-8 byte. The URL must already pass
 * `isGoogleAdsServableUrl` (no userinfo, no stray `%`).
 */
export function googleAdsGoSerializedUrlBytes(trimmedUrl: string): number {
  const schemeEnd = trimmedUrl.indexOf('://') + 3;
  const rest = trimmedUrl.slice(schemeEnd);
  const hash = rest.indexOf('#');
  const beforeFragment = hash === -1 ? rest : rest.slice(0, hash);
  const fragment = hash === -1 ? null : rest.slice(hash + 1);
  const question = beforeFragment.indexOf('?');
  const beforeQuery = question === -1 ? beforeFragment : beforeFragment.slice(0, question);
  const query = question === -1 ? null : beforeFragment.slice(question + 1);
  const slash = beforeQuery.indexOf('/');
  const host = slash === -1 ? beforeQuery : beforeQuery.slice(0, slash);
  const path = slash === -1 ? '' : beforeQuery.slice(slash);

  let bytes = schemeEnd + goEscapedBytes(host, 'host') + goEscapedBytes(path, 'path');
  if (query !== null) bytes += 1 + utf8ByteLength(query);
  if (fragment !== null) bytes += 1 + goEscapedBytes(fragment, 'fragment');
  return bytes;
}

/** Characters Go leaves as they are in each component (`shouldEscape`), beyond ASCII letters and digits. */
const GO_UNESCAPED: Record<'host' | 'path' | 'fragment', string> = {
  host: '-_.~!$&\'()*+,;=:[]<>"',
  path: '-_.~$&+,/:;=@',
  fragment: '-_.~$&+,/:;=?@!()*',
};
/** Characters Go's `validEncoded` accepts as already escaped in a raw path or fragment. */
const GO_VALID_ENCODED_EXTRA = "!$&'()*+,;=:@[]%";

/**
 * One URL component's length as Go writes it. A path or fragment made only of characters Go accepts
 * as already escaped is written as typed; anything else (always the host) is percent-decoded byte by
 * byte, as Go does even when the bytes are not valid UTF-8, and every byte Go escapes becomes three.
 */
function goEscapedBytes(raw: string, mode: 'host' | 'path' | 'fragment'): number {
  const plain = (ch: string): boolean => /[A-Za-z0-9]/.test(ch) || GO_UNESCAPED[mode].includes(ch);
  if (mode !== 'host' && [...raw].every((ch) => plain(ch) || GO_VALID_ENCODED_EXTRA.includes(ch) || (mode === 'fragment' && ch === '?'))) {
    return raw.length;
  }
  const decoded = goUnescapedBytes(raw);
  let total = 0;
  for (const byte of decoded) total += byte < 0x80 && plain(String.fromCharCode(byte)) ? 1 : 3;
  return total;
}

/**
 * Go's `unescape`: each `%XX` becomes that one byte, valid UTF-8 or not, and every other character its
 * UTF-8 bytes. `isGoogleAdsServableUrl` has already refused a `%` not followed by two hex digits.
 */
function goUnescapedBytes(raw: string): number[] {
  const out: number[] = [];
  const encoder = new TextEncoder();
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '%' && /^[0-9A-Fa-f]{2}$/.test(raw.slice(i + 1, i + 3))) {
      out.push(parseInt(raw.slice(i + 1, i + 3), 16));
      i += 2;
      continue;
    }
    const codePoint = raw.codePointAt(i) ?? 0;
    const ch = String.fromCodePoint(codePoint);
    out.push(...encoder.encode(ch));
    if (codePoint > 0xffff) i++;
  }
  return out;
}

function issue(field: CampaignGoogleLeadFormIssue['field'], message: string): CampaignGoogleLeadFormIssue {
  return { field, message };
}

/** A required text box: blank is refused, then the rune limit. */
function requiredText(field: CampaignGoogleLeadFormIssue['field'], label: string, value: string, max: number): CampaignGoogleLeadFormIssue | null {
  if (value === '') return issue(field, `Enter the ${label}.`);
  return runeLimit(field, label, value, max);
}

/** Runes, as Go's `utf8.RuneCountInString` counts them, so an emoji is one character as upstream sees it. */
function runeLimit(field: CampaignGoogleLeadFormIssue['field'], label: string, value: string, max: number): CampaignGoogleLeadFormIssue | null {
  const runes = [...value].length;
  if (runes > max) return issue(field, `The ${label} is ${runes} characters — the limit is ${max}.`);
  return null;
}
