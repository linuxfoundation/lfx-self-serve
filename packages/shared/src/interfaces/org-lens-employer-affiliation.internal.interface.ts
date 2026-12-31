// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * #4314 — one warehouse row behind the employer-membership lookup: a Salesforce account whose
 * normalized name matched one of the caller's current employers, and dbt's modeled verdict on
 * whether that account holds a membership. Internal to the BFF read; the wire contract
 * (`OrgLensEmployerAffiliation`) carries neither the account id nor the verdict itself.
 */
export interface OrgLensEmployerMembershipWarehouseRow {
  ACCOUNT_ID: string;
  ACCOUNT_NAME: string;
  /** The account name reduced by the SQL match-key expression — what the row was selected on. */
  MATCH_KEY: string;
  /**
   * dbt's modeled membership verdict for the account; `null` when the model has no verdict.
   *
   * `null` is an unknown, never a checked negative: the caller must not fold it into `false`, or the
   * `affiliated-non-member` copy ends up stating that a company holds no membership on the strength
   * of a question the model declined to answer. Only `false` is a negative anyone checked.
   */
  IS_MEMBER: boolean | null;
}
