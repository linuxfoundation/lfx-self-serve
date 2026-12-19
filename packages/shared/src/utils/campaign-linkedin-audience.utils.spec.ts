// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { linkedInAudienceValueLabel } from './campaign-linkedin-audience.utils';

describe('linkedInAudienceValueLabel', () => {
  it.each([
    ['seniority', 'urn:li:seniority:5', 'Manager'],
    ['seniority', 'urn:li:seniority:10', 'Owner'],
    ['seniority', 'urn:li:seniority:99', 'Seniority #99'],
    ['job_function', 'urn:li:function:8', 'Engineering'],
    ['job_function', 'urn:li:function:26', 'Support'],
    ['job_function', 'urn:li:function:400', 'Job function #400'],
    ['company_size', 'SIZE_1', '1 employee'],
    ['company_size', 'SIZE_11_TO_50', '11–50'],
    ['company_size', 'SIZE_10001_OR_MORE', '10,001+'],
    ['company_size', 'urn:li:staffCountRange:(51,200)', '51–200'],
    ['company_size', 'SIZE_12_TO_50', 'SIZE_12_TO_50'],
    ['industry', 'urn:li:industry:4', 'Industry #4'],
    ['country', 'urn:li:geo:103644278', 'United States'],
    ['country', 'urn:li:geo:90009', 'Location #90009'],
    ['industry', 'urn:li:geo:4', 'urn:li:geo:4'],
    ['seniority', 'urn:li:function:8', 'urn:li:function:8'],
    ['toString', 'urn:li:industry:4', 'urn:li:industry:4'],
  ])('%s %s reads as %s', (dimension, value, expected) => {
    expect(linkedInAudienceValueLabel(dimension, value)).toBe(expected);
  });

  // campaign-service's value_name (lfx-v2-campaign-service#887) is preferred for industry and country only (#7483).
  it.each([
    ['industry', 'urn:li:industry:4', 'Software Development', 'Software Development'],
    ['industry', 'urn:li:industry:4', '  Software Development  ', 'Software Development'],
    ['country', 'urn:li:geo:90009', 'Ireland', 'Ireland'],
    ['country', 'urn:li:geo:103644278', 'United States of America', 'United States of America'],
    ['industry', 'urn:li:industry:4', undefined, 'Industry #4'],
    ['industry', 'urn:li:industry:4', '   ', 'Industry #4'],
    ['industry', 'urn:li:industry:4', 42, 'Industry #4'],
    ['industry', 'urn:li:industry:4', 'Soft\u0007ware', 'Industry #4'],
    ['industry', 'urn:li:industry:4', 'x'.repeat(201), 'Industry #4'],
    ['country', 'urn:li:geo:103644278', null, 'United States'],
    ['seniority', 'urn:li:seniority:5', 'Not the fixed list', 'Manager'],
    ['company_size', 'SIZE_11_TO_50', 'Not the fixed list', '11–50'],
  ])('%s %s with value_name %j reads as %s', (dimension, value, valueName, expected) => {
    expect(linkedInAudienceValueLabel(dimension, value, valueName)).toBe(expected);
  });
});
