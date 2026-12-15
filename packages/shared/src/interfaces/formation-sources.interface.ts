// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** One committee or mailing list the formation team can pick as a project's formation committee or formation mailing list. */
export interface FormationSourceOption {
  uid: string;
  /** Display name: the committee's display name or name, or the mailing list's title or group name. */
  name: string;
}

/** The markers currently stored in the project's settings. `null` means not set. */
export interface FormationSourceMarkers {
  formation_committee_uid: string | null;
  formation_mailing_list_uid: string | null;
}

/** `GET /api/formations/:projectUid/sources`: the current markers and the project's own committees and mailing lists to pick from. */
export interface FormationSourcesResponse extends FormationSourceMarkers {
  committees: FormationSourceOption[];
  mailing_lists: FormationSourceOption[];
}

/**
 * `PUT /api/formations/:projectUid/sources`. Only the keys present change; an empty string clears a marker. At least one key is required.
 */
export interface UpdateFormationSourcesRequest {
  formation_committee_uid?: string;
  formation_mailing_list_uid?: string;
}

/** The part of an HTTP error the formation edit drawer reads: the status and the server's error body (its `code`). */
export interface FormationWriteError {
  status: number;
  error?: unknown;
}

/** How one of the drawer's writes ended. `ok: false` carries the error; the drawer uses `null` outside this type when a write was not sent or never completed. */
export interface FormationWriteOutcome {
  ok: boolean;
  error?: FormationWriteError;
}

/** One entry of a formation source picker; `disabled` marks a stored marker that is no longer on the project. */
export interface FormationSourcePickerOption {
  value: string;
  label: string;
  disabled: boolean;
}
