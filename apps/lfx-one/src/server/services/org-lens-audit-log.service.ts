// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  ORG_AUDIT_LOG_ACTOR_TYPES,
  ORG_AUDIT_LOG_CHANGE_KINDS,
  ORG_AUDIT_LOG_CHANGED_FIELDS,
  ORG_AUDIT_LOG_GROUP_TYPES,
  ORG_AUDIT_LOG_TABLE,
  ORG_AUDIT_LOG_UNAVAILABLE_CODE,
  ORG_AUDIT_LOG_UNAVAILABLE_MESSAGE,
} from '@lfx-one/shared/constants';
import type {
  OrgAuditLogActorType,
  OrgAuditLogChangedField,
  OrgAuditLogChangeKind,
  OrgAuditLogEntry,
  OrgAuditLogGroupType,
  OrgAuditLogQuery,
  OrgAuditLogResponse,
  OrgAuditLogRow,
  OrgAuditLogScope,
  OrgAuditLogSqlFragment,
  OrgAuditLogSummaryRow,
} from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import { MicroserviceError } from '../errors';
import { isMissingObjectError } from '../helpers/snowflake-error.helper';
import { resolveLfxOnePlatinumSchema } from '../helpers/snowflake-schema.helper';
import { escapeSqlLikePattern } from '../helpers/validation.helper';
import { logger } from './logger.service';
import { SnowflakeService } from './snowflake.service';

export class OrgLensAuditLogService {
  private readonly snowflakeService = SnowflakeService.getInstance();

  public async getAuditLog(req: Request, scope: OrgAuditLogScope, query: OrgAuditLogQuery, operation: string): Promise<OrgAuditLogResponse> {
    const table = `${resolveLfxOnePlatinumSchema()}.${ORG_AUDIT_LOG_TABLE}`;
    const base = this.baseFilter(scope, query);
    const performedBy = this.performedByFilter(query);
    const highImpact = query.highImpactOnly ? 'IS_HIGH_IMPACT' : 'TRUE';

    const pageSql = `
      SELECT
        _KEY AS ID,
        HISTORY_ENTRY_KEY,
        ACCOUNT_ID,
        TO_VARCHAR(OCCURRED_TS, 'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"') AS OCCURRED_AT,
        CHANGE_KIND,
        ARRAY_TO_STRING(CHANGED_FIELDS, ',') AS CHANGED_FIELDS,
        GROUP_TYPE,
        COMMITTEE_UID,
        COMMITTEE_NAME,
        PROJECT_UID,
        BEFORE_MEMBER_NAME,
        AFTER_MEMBER_NAME,
        BEFORE_ROLE_NAME,
        AFTER_ROLE_NAME,
        BEFORE_VOTING_STATUS,
        AFTER_VOTING_STATUS,
        BEFORE_ORGANIZATION_NAME,
        AFTER_ORGANIZATION_NAME,
        IS_BEFORE_COMPANY,
        IS_AFTER_COMPANY,
        ACTOR_NAME,
        ACTOR_TYPE,
        IS_IMPERSONATED,
        IS_HIGH_IMPACT,
        HIGH_IMPACT_REASON
      FROM ${table} AS AUDIT_LOG
      WHERE ${base.sql} AND ${performedBy.sql} AND ${highImpact}
      ORDER BY ${this.orderBy(query)}
      LIMIT ${query.pageSize} OFFSET ${(query.page - 1) * query.pageSize}
    `;
    const pageBinds = [...base.binds, ...performedBy.binds];

    const [companyEmployee, lfStaff, automated] = ORG_AUDIT_LOG_ACTOR_TYPES;
    const summarySql = `
      SELECT
        COUNT_IF(${performedBy.sql} AND ${highImpact}) AS TOTAL,
        COUNT_IF(ACTOR_TYPE = ? AND ${highImpact}) AS COMPANY_EMPLOYEE,
        COUNT_IF(ACTOR_TYPE = ? AND ${highImpact}) AS LF_STAFF,
        COUNT_IF(ACTOR_TYPE = ? AND ${highImpact}) AS AUTOMATED,
        COUNT_IF(IS_HIGH_IMPACT AND ${performedBy.sql}) AS HIGH_IMPACT
      FROM ${table}
      WHERE ${base.sql}
    `;
    const summaryBinds = [...performedBy.binds, companyEmployee, lfStaff, automated, ...performedBy.binds, ...base.binds];

    logger.debug(req, operation, 'Reading the audit log', {
      account_count: scope.accountIds.length,
      family: scope.familyAccountId !== null,
      sort: query.sort,
      page: query.page,
      page_size: query.pageSize,
    });

    let rows: OrgAuditLogRow[];
    let summary: OrgAuditLogSummaryRow | undefined;
    try {
      const options = { expectMissingObject: ORG_AUDIT_LOG_TABLE };
      const [pageResult, summaryResult] = await Promise.all([
        this.snowflakeService.execute<OrgAuditLogRow>(pageSql, pageBinds, options),
        this.snowflakeService.execute<OrgAuditLogSummaryRow>(summarySql, summaryBinds, options),
      ]);
      rows = pageResult.rows;
      summary = summaryResult.rows[0];
    } catch (error) {
      if (isMissingObjectError(error, ORG_AUDIT_LOG_TABLE)) {
        logger.warning(req, operation, 'Audit log table is not built in this environment', { table: ORG_AUDIT_LOG_TABLE });
        throw new MicroserviceError(ORG_AUDIT_LOG_UNAVAILABLE_MESSAGE, 503, ORG_AUDIT_LOG_UNAVAILABLE_CODE, {
          operation,
          service: 'snowflake',
          originalError: error instanceof Error ? error : undefined,
        });
      }
      throw error;
    }

    return {
      data: rows.map((row) => this.toEntry(row)),
      total: Number(summary?.TOTAL ?? 0),
      page: query.page,
      pageSize: query.pageSize,
      summary: {
        companyEmployee: Number(summary?.COMPANY_EMPLOYEE ?? 0),
        lfStaff: Number(summary?.LF_STAFF ?? 0),
        automated: Number(summary?.AUTOMATED ?? 0),
        highImpact: Number(summary?.HIGH_IMPACT ?? 0),
      },
      complete: scope.complete,
      excludedCount: scope.excludedCount,
    };
  }

  private baseFilter(scope: OrgAuditLogScope, query: OrgAuditLogQuery): OrgAuditLogSqlFragment {
    const clauses: string[] = [];
    const binds: string[] = [];

    if (scope.familyAccountId !== null) {
      clauses.push('FAMILY_ACCOUNT_ID = ?');
      binds.push(scope.familyAccountId);
    }
    clauses.push(`ACCOUNT_ID IN (${scope.accountIds.map(() => '?').join(', ')})`);
    binds.push(...scope.accountIds);

    clauses.push('OCCURRED_TS >= TO_TIMESTAMP_NTZ(TO_DATE(?))', 'OCCURRED_TS < DATEADD(DAY, 1, TO_TIMESTAMP_NTZ(TO_DATE(?)))');
    binds.push(query.from, query.to);

    if (query.types.length > 0) {
      clauses.push(`GROUP_TYPE IN (${query.types.map(() => '?').join(', ')})`);
      binds.push(...query.types);
    }

    if (query.search) {
      const columns = [
        'COMMITTEE_NAME',
        'BEFORE_MEMBER_NAME',
        'AFTER_MEMBER_NAME',
        'BEFORE_ROLE_NAME',
        'AFTER_ROLE_NAME',
        'BEFORE_VOTING_STATUS',
        'AFTER_VOTING_STATUS',
        'BEFORE_ORGANIZATION_NAME',
        'AFTER_ORGANIZATION_NAME',
        'ACTOR_NAME',
      ];
      const pattern = `%${escapeSqlLikePattern(query.search)}%`;
      clauses.push(`(${columns.map((column) => `${column} ILIKE ? ESCAPE '!'`).join(' OR ')})`);
      binds.push(...columns.map(() => pattern));
    }

    return { sql: clauses.join(' AND '), binds };
  }

  private performedByFilter(query: OrgAuditLogQuery): OrgAuditLogSqlFragment {
    return query.performedBy ? { sql: 'ACTOR_TYPE = ?', binds: [query.performedBy] } : { sql: 'TRUE', binds: [] };
  }

  private orderBy(query: OrgAuditLogQuery): string {
    const direction = query.direction === 'asc' ? 'ASC' : 'DESC';
    const tieBreak = 'HISTORY_ENTRY_KEY ASC, ACCOUNT_ID ASC';
    switch (query.sort) {
      case 'change':
        return `CHANGE_KIND ${direction} NULLS LAST, ARRAY_TO_STRING(AUDIT_LOG.CHANGED_FIELDS, ',') ${direction}, OCCURRED_TS DESC, ${tieBreak}`;
      case 'type':
        return `GROUP_TYPE ${direction} NULLS LAST, OCCURRED_TS DESC, ${tieBreak}`;
      case 'performedBy':
        return `ACTOR_NAME ${direction} NULLS LAST, ACTOR_TYPE ${direction} NULLS LAST, OCCURRED_TS DESC, ${tieBreak}`;
      default:
        return `OCCURRED_TS ${direction}, ${tieBreak}`;
    }
  }

  private toEntry(row: OrgAuditLogRow): OrgAuditLogEntry {
    return {
      id: row.ID,
      historyEntryKey: row.HISTORY_ENTRY_KEY,
      accountId: row.ACCOUNT_ID,
      occurredAt: row.OCCURRED_AT ?? '',
      changeKind: this.pick<OrgAuditLogChangeKind>(row.CHANGE_KIND, ORG_AUDIT_LOG_CHANGE_KINDS),
      changedFields: (row.CHANGED_FIELDS ?? '')
        .split(',')
        .map((field) => this.pick<OrgAuditLogChangedField>(field, ORG_AUDIT_LOG_CHANGED_FIELDS))
        .filter((field): field is OrgAuditLogChangedField => field !== null),
      groupType: this.pick<OrgAuditLogGroupType>(row.GROUP_TYPE, ORG_AUDIT_LOG_GROUP_TYPES),
      committeeUid: row.COMMITTEE_UID ?? null,
      committeeName: row.COMMITTEE_NAME ?? null,
      projectUid: row.PROJECT_UID ?? null,
      beforeMemberName: row.BEFORE_MEMBER_NAME ?? null,
      afterMemberName: row.AFTER_MEMBER_NAME ?? null,
      beforeRoleName: row.BEFORE_ROLE_NAME ?? null,
      afterRoleName: row.AFTER_ROLE_NAME ?? null,
      beforeVotingStatus: row.BEFORE_VOTING_STATUS ?? null,
      afterVotingStatus: row.AFTER_VOTING_STATUS ?? null,
      beforeOrganizationName: row.BEFORE_ORGANIZATION_NAME ?? null,
      afterOrganizationName: row.AFTER_ORGANIZATION_NAME ?? null,
      isBeforeCompany: row.IS_BEFORE_COMPANY === true,
      isAfterCompany: row.IS_AFTER_COMPANY === true,
      actorName: row.ACTOR_NAME ?? null,
      actorType: this.pick<OrgAuditLogActorType>(row.ACTOR_TYPE, ORG_AUDIT_LOG_ACTOR_TYPES),
      isImpersonated: row.IS_IMPERSONATED === true,
      isHighImpact: row.IS_HIGH_IMPACT === true,
      highImpactReason: row.HIGH_IMPACT_REASON ?? null,
    };
  }

  private pick<T extends string>(value: string | null | undefined, allowed: readonly T[]): T | null {
    return value && (allowed as readonly string[]).includes(value) ? (value as T) : null;
  }
}
