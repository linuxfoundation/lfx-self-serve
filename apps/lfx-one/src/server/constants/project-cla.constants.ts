// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

export const PROJECT_CLA_SFID_LOCALS_KEY = 'projectClaSfid';

/** Holds EasyCLA's own record of the group, which carries the fields the lens payload withholds by default. */
export const PROJECT_CLA_GROUP_LOCALS_KEY = 'projectClaGroup';

export const PROJECT_CLA_READ_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD']);

export const PROJECT_CLA_RELAYED_REJECTION_STATUSES: ReadonlySet<number> = new Set([400, 409, 422]);
