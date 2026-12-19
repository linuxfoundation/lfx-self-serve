// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LINKEDIN_GEO_RESOLVE_MAP, LINKEDIN_STAFF_COUNT_RANGES, LINKEDIN_TARGETING_STATIC_VALUES } from '../constants/campaign.constants';
import type { LinkedInTargetingEntity } from '../interfaces/campaign.interface';

/**
 * Names for the values of campaign-service's LinkedIn audience read (#7383). campaign-service returns each pivot value
 * verbatim (`design/linkedin_audience.go`): a URN such as `urn:li:seniority:5` for job function, seniority, industry
 * and country, and LinkedIn's own company-size token (`SIZE_11_TO_50`) for company size.
 *
 * Seniority, job function and company size have fixed value lists, named from `LINKEDIN_TARGETING_STATIC_VALUES`.
 * Industry and country have no fixed list: campaign-service may send LinkedIn's own name for them as `value_name`
 * (lfx-v2-campaign-service#887, behind its `LINKEDIN_ADS_AUDIENCE_VALUE_NAMES_ENABLED` flag), which is preferred when
 * usable (#7483). Without it, a country the geo map knows is named, and any other value reads as its kind and
 * LinkedIn id. A value of no recognised shape is shown as it came.
 */

function namesByUrn(entities: readonly LinkedInTargetingEntity[]): ReadonlyMap<string, string> {
  return new Map(entities.map((entity) => [entity.urn, entity.name]));
}

/** Each fixed-list dimension's names, kept apart so a value is only ever named from its own dimension's list. */
const STATIC_NAMES: Readonly<Record<string, ReadonlyMap<string, string>>> = {
  seniority: namesByUrn(LINKEDIN_TARGETING_STATIC_VALUES.seniorities),
  job_function: namesByUrn(LINKEDIN_TARGETING_STATIC_VALUES.jobFunctions),
  company_size: namesByUrn(LINKEDIN_TARGETING_STATIC_VALUES.staffCountRanges),
};

const COUNTRY_NAME_BY_URN: ReadonlyMap<string, string> = new Map(Object.values(LINKEDIN_GEO_RESOLVE_MAP).map((target) => [target.urn, target.label]));

/** The upper bound LinkedIn writes for its open-ended largest company size, `urn:li:staffCountRange:(10001,2147483647)`. */
const OPEN_ENDED_STAFF_COUNT = '2147483647';

/** Per dimension: the URN prefix of its values, and how an id with no name reads. */
const ID_FALLBACKS: Readonly<Record<string, { prefix: string; kind: string }>> = {
  seniority: { prefix: 'urn:li:seniority:', kind: 'Seniority' },
  job_function: { prefix: 'urn:li:function:', kind: 'Job function' },
  industry: { prefix: 'urn:li:industry:', kind: 'Industry' },
  country: { prefix: 'urn:li:geo:', kind: 'Location' },
};

/** The dimensions campaign-service names through `value_name`; it never names the fixed-list ones. */
const SERVICE_NAMED_DIMENSIONS: ReadonlySet<string> = new Set(['industry', 'country']);

/** campaign-service's own bound on `value_name`, in characters (`design/linkedin_audience.go`). */
const SERVICE_VALUE_NAME_MAX_LENGTH = 200;

/** Any C0 or C1 control character: a name carrying one is not shown. */
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f-\u009f]/;

/** campaign-service's `value_name`, trimmed, when it is a usable name for this dimension; otherwise `null`. */
function serviceValueName(dimension: string, valueName: unknown): string | null {
  if (!SERVICE_NAMED_DIMENSIONS.has(dimension) || typeof valueName !== 'string') return null;
  const name = valueName.trim();
  if (name === '' || [...name].length > SERVICE_VALUE_NAME_MAX_LENGTH || CONTROL_CHARACTER.test(name)) return null;
  return name;
}

/** `SIZE_1`, `SIZE_11_TO_50`, `SIZE_10001_OR_MORE`: LinkedIn's company-size tokens. */
const SIZE_TOKEN = /^SIZE_([1-9][0-9]*)(?:_TO_([1-9][0-9]*)|(_OR_MORE))?$/;

/** The company-size URN a `SIZE_*` token stands for, or `null` when it is not one of LinkedIn's nine buckets. */
function staffCountUrnOfToken(token: string): string | null {
  const match = SIZE_TOKEN.exec(token);
  if (match === null) return null;
  const [, low, high, orMore] = match;
  const upper = orMore ? OPEN_ENDED_STAFF_COUNT : (high ?? low);
  const urn = `urn:li:staffCountRange:(${low},${upper})`;
  return (LINKEDIN_STAFF_COUNT_RANGES as readonly string[]).includes(urn) ? urn : null;
}

/**
 * The label the audience panel shows for one LinkedIn audience value: its LinkedIn name where one is known (for
 * industry and country, campaign-service's `valueName` first), else its kind and id (`Industry #4`), else the value
 * unchanged. `value` is already trimmed and non-empty; `valueName` is read off the unvalidated wire.
 */
export function linkedInAudienceValueLabel(dimension: string, value: string, valueName?: unknown): string {
  const serviceName = serviceValueName(dimension, valueName);
  if (serviceName !== null) return serviceName;
  if (dimension === 'company_size') {
    return STATIC_NAMES['company_size'].get(staffCountUrnOfToken(value) ?? value) ?? value;
  }
  if (dimension === 'country') {
    const country = COUNTRY_NAME_BY_URN.get(value);
    if (country !== undefined) return country;
  }
  if (dimension === 'seniority' || dimension === 'job_function') {
    const name = STATIC_NAMES[dimension].get(value);
    if (name !== undefined) return name;
  }
  const fallback = Object.hasOwn(ID_FALLBACKS, dimension) ? ID_FALLBACKS[dimension] : undefined;
  if (fallback !== undefined && value.startsWith(fallback.prefix)) {
    const id = value.slice(fallback.prefix.length);
    if (/^[0-9]+$/.test(id)) return `${fallback.kind} #${id}`;
  }
  return value;
}
