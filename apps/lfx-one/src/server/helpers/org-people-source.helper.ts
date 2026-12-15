// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { OrgMaintainerRolesTable, OrgPeopleRelation, OrgPeopleSource, SnowflakeQueryOptions } from '@lfx-one/shared/interfaces';

import { resolveLfxOnePlatinumSchema } from './snowflake-schema.helper';

/**
 * The People tables of a CDP company (lfx-self-serve#2092): the account tables' twins, keyed by the CDP id in `CDP_ID`
 * instead of the account in `ACCOUNT_ID`, with the columns the People reads select.
 */
const CDP_PEOPLE_RELATIONS: Readonly<Record<OrgPeopleRelation, string>> = {
  ORG_PEOPLE_ALL_RANGES: 'CDP_PEOPLE_ALL_RANGES',
  ORG_PEOPLE_CONTRIBUTORS_DAILY: 'CDP_PEOPLE_CONTRIBUTORS_DAILY',
  ORG_PEOPLE_CODE_CONTRIBUTIONS: 'CDP_PEOPLE_CODE_CONTRIBUTIONS',
  ORG_MAINTAINER_ROLES: 'CDP_MAINTAINER_ROLES',
  ORG_PEOPLE_COMMITTEE_MEMBERSHIP: 'CDP_PEOPLE_COMMITTEE_MEMBERSHIP',
  ORG_PEOPLE_EVENTS: 'CDP_PEOPLE_EVENTS',
  ORG_EVENT_PARTICIPATION: 'CDP_EVENT_PARTICIPATION',
  ORG_EVENT_PARTICIPATION_SUMMARY: 'CDP_EVENT_PARTICIPATION_SUMMARY',
  ORG_PEOPLE_TRAINING: 'CDP_PEOPLE_TRAINING',
  ORG_PEOPLE_TRAINING_PAIRS: 'CDP_PEOPLE_TRAINING_PAIRS',
  ORG_PEOPLE_TRAINING_COURSE_STATUS: 'CDP_PEOPLE_TRAINING_COURSE_STATUS',
  ORG_TRAINING_OUTSIDE_LEARNERS: 'CDP_TRAINING_OUTSIDE_LEARNERS',
};

/** The bare table name a People read uses for the source: the account relation itself, or its CDP twin. */
export function orgPeopleTableName(source: OrgPeopleSource, relation: OrgPeopleRelation): string {
  return source === 'account' ? relation : CDP_PEOPLE_RELATIONS[relation];
}

/**
 * The qualified table a People read uses for the source. An account read keeps its fixed schema; a CDP read follows the
 * guarded `LFX_ONE_PLATINUM_SCHEMA` override like the other CDP reads, resolved on every call.
 */
export function orgPeopleTable(source: OrgPeopleSource, relation: OrgPeopleRelation): string {
  return source === 'account' ? `ANALYTICS.PLATINUM_LFX_ONE.${relation}` : `${resolveLfxOnePlatinumSchema()}.${orgPeopleTableName(source, relation)}`;
}

/**
 * The Snowflake options of a People read. An account read keeps its own. A CDP read names its tables as possibly missing:
 * one not built yet in production still fails the read, without counting toward the shared Snowflake circuit breaker.
 */
export function orgPeopleQueryOptions(
  source: OrgPeopleSource,
  relations: readonly OrgPeopleRelation[],
  options?: SnowflakeQueryOptions
): SnowflakeQueryOptions | undefined {
  if (source === 'account') return options;
  return { ...options, expectMissingObject: relations.map((relation) => orgPeopleTableName(source, relation)) };
}

/**
 * A contact column of a People read (`expression`, by default the column itself). A CDP company's people are served
 * without contact data, so a CDP read selects NULL whatever the table holds.
 */
export function orgPeopleContactColumn(source: OrgPeopleSource, column: 'EMAIL' | 'TITLE' | 'JOB_TITLE' | 'PHOTO', expression: string = column): string {
  return source === 'account' ? expression : `NULL AS ${column}`;
}

/** The maintainer roles table a read may find missing, by source. */
export function orgMaintainerRolesTableName(source: OrgPeopleSource): Extract<OrgMaintainerRolesTable, 'ORG_MAINTAINER_ROLES' | 'CDP_MAINTAINER_ROLES'> {
  return source === 'account' ? 'ORG_MAINTAINER_ROLES' : 'CDP_MAINTAINER_ROLES';
}

/** The company key column of a People table: the Salesforce account, or the CDP id. */
export function orgPeopleKeyColumn(source: OrgPeopleSource): 'ACCOUNT_ID' | 'CDP_ID' {
  return source === 'account' ? 'ACCOUNT_ID' : 'CDP_ID';
}
