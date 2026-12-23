// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Allowed values for a project's formation definition: its licenses, contribution agreement, governance document and
 * repositories. The lists mirror the enums in the project service's API design; the upstream service rejects any other
 * value, so change both together.
 */
export const FORMATION_SOFTWARE_LICENSES = [
  'Apache-2.0',
  'MIT',
  'BSD-3-Clause',
  'BSD-2-Clause',
  'GPL-2.0-only',
  'GPL-2.0-or-later',
  'GPL-3.0-or-later',
  'LGPL-2.1-or-later',
  'MPL-2.0',
  'ISC',
  'EPL-2.0',
  'GPL-2.0',
  'GPL-3.0',
  'LGPL-2.1',
  'LGPL-3.0',
  'Community Specification License 1.0',
  'Other',
  'TBD / NA',
] as const;

export const FORMATION_SPECIFICATION_LICENSES = [
  'Community Specification License 1.0',
  'Joint Development Foundation Final Specification Agreement (FSA)',
  'OWFa 1.0 (Patent and Copyright Grants)',
  'OWFa 0.9 (Patent Only)',
  'CC-BY-4.0',
  'CC-BY-SA-4.0',
  'CC0-1.0',
  'Apache-2.0',
  'Community Specification License',
  'RAND-RF',
  'RAND',
  'International Mode',
  'W3C Mode',
  'Open Web Foundation Agreement 1.0 Mode',
  'No Patent License',
  'Not Applicable',
] as const;

export const FORMATION_DOCUMENTATION_LICENSES = ['CC-BY-4.0', 'CC-BY-SA-4.0', 'CC0-1.0', 'Apache-2.0', 'MIT'] as const;

export const FORMATION_DATA_LICENSES = [
  'CDLA-Permissive-2.0',
  'CDLA-Permissive-1.0',
  'CDLA-Sharing-1.0',
  'OpenMDW-1.0',
  'ODbL-1.0',
  'CC-BY-4.0',
  'CC0-1.0',
] as const;

export const FORMATION_CONTRIBUTION_AGREEMENT_NEEDED_VALUES = ['Yes', 'No', 'Not Defined'] as const;

/** Allowed values per enumerated field. */
export const FORMATION_DEFINITION_ENUM_VALUES = {
  software_license: FORMATION_SOFTWARE_LICENSES,
  specification_license: FORMATION_SPECIFICATION_LICENSES,
  documentation_license: FORMATION_DOCUMENTATION_LICENSES,
  data_license: FORMATION_DATA_LICENSES,
  contribution_agreement_needed: FORMATION_CONTRIBUTION_AGREEMENT_NEEDED_VALUES,
} as const;

export const FORMATION_DEFINITION_URL_KEYS = ['contribution_agreement_url', 'governance_document_url'] as const;

export const FORMATION_DEFINITION_URL_MAX_LENGTH = 2048;

export const FORMATION_DEFINITION_SUCCESS_MESSAGE = 'Licensing and governance updated.';

/** User-facing copy per outcome of reading or writing the formation definition. */
export const FORMATION_DEFINITION_ERROR_MESSAGES = {
  notAllowed: 'Only the formation team can change licensing and governance.',
  invalidValue: "That value can't be saved. Check the fields and try again.",
  invalidUrl: 'Enter a full web address starting with http:// or https://.',
  conflict: 'Someone else changed these fields. Reload to see the latest, then try again.',
  notFound: "This project couldn't be found.",
  generic: "Couldn't save. Try again.",
} as const;
