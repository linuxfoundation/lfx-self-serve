// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CDP_PEOPLE_RELATIONS } from '@lfx-one/shared/constants';
import type { OrgMaintainerRolesTable, OrgPeopleRelation, OrgPeopleSource, SnowflakeQueryOptions } from '@lfx-one/shared/interfaces';

import { resolveLfxOnePlatinumSchema } from './snowflake-schema.helper';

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
