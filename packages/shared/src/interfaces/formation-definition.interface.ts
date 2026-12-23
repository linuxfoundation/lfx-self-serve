// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Observable } from 'rxjs';

import type { FORMATION_DEFINITION_ENUM_VALUES, FORMATION_DEFINITION_URL_KEYS } from '../constants/formation-definition.constants';

/**
 * The editable fields of a project's formation definition. The write is a full replace: a field left out is cleared.
 */
export type FormationDefinitionFields = {
  -readonly [K in keyof typeof FORMATION_DEFINITION_ENUM_VALUES]?: (typeof FORMATION_DEFINITION_ENUM_VALUES)[K][number];
} & {
  [K in (typeof FORMATION_DEFINITION_URL_KEYS)[number]]?: string;
} & {
  /** Unset means the project has repositories. */
  has_repositories?: boolean;
};

/** The formation definition as stored. A project with none stored returns only its `uid`. */
export type FormationDefinition = FormationDefinitionFields & {
  uid: string;
  created_at?: string;
  updated_at?: string;
};

/** A stored formation definition with the version a later write must be based on. */
export interface VersionedFormationDefinition {
  definition: FormationDefinition;
  etag: string;
}

/** What the card hands the edit drawer. The card owns the write so dismissing the drawer cannot cancel it. */
export interface FormationDefinitionEditDrawerData {
  projectUid: string;
  save: (fields: FormationDefinitionFields, etag: string) => Observable<void>;
}
