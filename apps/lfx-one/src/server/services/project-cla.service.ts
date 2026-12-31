// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GITHUB_CONNECTION_STATUSES,
  PROJECT_CLA_ACTIVITY_CSV_CLA_GROUP_COLUMN,
  PROJECT_CLA_ACTIVITY_CSV_HEADER,
  PROJECT_CLA_ACTIVITY_CSV_MAX_PAGES,
  PROJECT_CLA_ACTIVITY_ERRORS,
  PROJECT_CLA_ACTIVITY_PAGE_SIZE,
  PROJECT_CLA_ERROR_CODES,
  PROJECT_CLA_ERROR_MESSAGES,
  PROJECT_GERRIT_INSTANCE_COPY,
  PROJECT_CCLA_CONTRIBUTORS_CSV_HEADER,
  PROJECT_CCLA_CONTRIBUTORS_CSV_MAX_PAGES,
  PROJECT_CCLA_CONTRIBUTORS_MAX,
  PROJECT_CCLA_SIGNATURES_PAGE_SIZE,
  PROJECT_GITLAB_GROUP_COPY,
  PROJECT_ICLA_SIGNATURE_ERRORS,
  PROJECT_ICLA_SIGNATURES_PAGE_SIZE,
  SALESFORCE_ID_PATTERN,
} from '@lfx-one/shared/constants';
import type {
  ProjectCclaContributor,
  ProjectCclaContributorList,
  ProjectCclaManager,
  ProjectCclaSignature,
  ProjectCclaSignaturePage,
  ProjectCclaSignatureQuery,
  ProjectClaActivityEntry,
  ProjectClaActivityPage,
  ProjectClaActivityQuery,
  ProjectClaActivityScope,
  ProjectClaDownloadLink,
  ProjectClaGroup,
  ProjectClaGroupDetail,
  ProjectClaGroupProject,
  ProjectGerritInstance,
  ProjectGithubConnectionStatus,
  ProjectGithubOrganization,
  ProjectGithubOrganizationConfig,
  ProjectGithubRepository,
  ProjectGithubRepositoryOwnership,
  ProjectGitlabGroup,
  ProjectGitlabRepository,
  ProjectIclaSignature,
  ProjectIclaSignaturePage,
  ProjectIclaSignatureQuery,
} from '@lfx-one/shared/interfaces';
import {
  cclaApprovalCriteriaFrom,
  githubOrgDisassociateBlock,
  githubRepoLockReason,
  gitlabGroupRejectionCopy,
  gitlabGroupUrl,
  iclaInvalidationReasonText,
  isHttpsUrl,
  isSameClaGroup,
  isSameGitlabGroupPath,
  rowsToCsv,
  toGitlabInstallUrl,
} from '@lfx-one/shared/utils';
import type { Request } from 'express';

import type {
  EasyClaCclaSignature,
  EasyClaCclaSignatureList,
  EasyClaCorporateContributor,
  EasyClaCorporateContributorList,
  EasyClaEvent,
  EasyClaEventList,
  EasyClaFoundationMappingList,
  EasyClaGerrit,
  EasyClaGerritList,
  EasyClaGithubOrganization,
  EasyClaGroupProject,
  EasyClaGroupProjects,
  EasyClaGroupSummary,
  EasyClaGroupSummaryList,
  EasyClaIclaSignature,
  EasyClaIclaSignatureList,
  EasyClaProjectGithubOrganization,
  EasyClaProjectGithubOrganizationList,
  EasyClaProjectGithubRepository,
  EasyClaProjectGitlabOrganization,
  EasyClaProjectGitlabOrganizationList,
  EasyClaProjectGitlabRepository,
  EasyClaSignatureAclUser,
  EasyClaSignatureRecord,
  EasyClaSignedDocument,
  EasyClaTemplate,
  EasyClaUrlObject,
} from '../types/cla.types';
import { PROJECT_CLA_RELAYED_REJECTION_STATUSES } from '../constants';
import { MicroserviceError, ResourceNotFoundError } from '../errors';
import { claServiceBaseUrl } from '../helpers/cla-service-url.helper';
import { gatewayFetch } from '../helpers/gateway-fetch.helper';
import { gatewayFetchBinary } from '../helpers/gateway-fetch-binary.helper';
import { isImpersonating } from '../utils/auth-helper';
import { producerMessageFrom } from './cla.service';
import { logger } from './logger.service';
import { ProjectClaAccessService } from './project-cla-access.service';
import { ProjectService } from './project.service';

const SERVICE = 'project_cla_service';

/** How many CLA Groups the list leaves out are read at a time, each through its own projects. */
const LEFT_OUT_CLA_GROUP_BATCH_SIZE = 5;

/** How many of its projects are tried for one such CLA Group before it is given up. */
const LEFT_OUT_CLA_GROUP_PROJECT_TRIES = 3;

/** How long all reads of such CLA Groups may take together, so they never hold a page EasyCLA's list already answered for long. */
const LEFT_OUT_CLA_GROUPS_TIME_LIMIT_MS = 10_000;

/** `work`, or `null` when it is not done by `deadline`. The work is not aborted; its late answer is dropped. */
async function byDeadline<T>(work: Promise<T>, deadline: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), Math.max(0, deadline - Date.now()));
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

export function toProjectClaError(error: unknown, operation: string): unknown {
  if (!(error instanceof MicroserviceError)) return error;

  const mapped = (statusCode: number, code: string, clientMessage: string | undefined): MicroserviceError =>
    new MicroserviceError(error.message, statusCode, code, { operation, service: SERVICE, clientMessage, transportFailure: error.transportFailure });

  if (error.statusCode === 401 || error.statusCode === 403) {
    return mapped(403, PROJECT_CLA_ERROR_CODES.forbidden, PROJECT_CLA_ERROR_MESSAGES.forbidden);
  }
  if (error.statusCode === 404) {
    return mapped(404, PROJECT_CLA_ERROR_CODES.notFound, PROJECT_CLA_ERROR_MESSAGES.notFound);
  }
  if (PROJECT_CLA_RELAYED_REJECTION_STATUSES.has(error.statusCode)) {
    return mapped(error.statusCode, PROJECT_CLA_ERROR_CODES.rejected, producerMessageFrom(error.errorBody) ?? undefined);
  }
  if (error.statusCode >= 500) {
    return mapped(error.statusCode === 504 ? 504 : 502, PROJECT_CLA_ERROR_CODES.unavailable, PROJECT_CLA_ERROR_MESSAGES.unavailable);
  }
  return mapped(error.statusCode, error.code, undefined);
}

function toGitlabGroupError(error: unknown, operation: string): unknown {
  const mapped = toProjectClaError(error, operation);
  if (!(mapped instanceof MicroserviceError) || mapped.code !== PROJECT_CLA_ERROR_CODES.rejected || !(error instanceof MicroserviceError)) return mapped;
  // EasyCLA's rejection text can name another project that owns the group, which this caller may not be allowed to see.
  const clientMessage = gitlabGroupRejectionCopy(producerMessageFrom(error.errorBody));
  if (clientMessage === PROJECT_GITLAB_GROUP_COPY.disassociateBlocked) {
    return new MicroserviceError(mapped.message, 409, PROJECT_CLA_ERROR_CODES.orgHasEnforcedRepositories, { operation, service: SERVICE, clientMessage });
  }
  return new MicroserviceError(mapped.message, mapped.statusCode, mapped.code, {
    operation,
    service: SERVICE,
    clientMessage,
    transportFailure: mapped.transportFailure,
  });
}

function toGerritInstanceError(error: unknown, operation: string, clientMessage: string): unknown {
  const mapped = toProjectClaError(error, operation);
  if (!(mapped instanceof MicroserviceError) || mapped.code !== PROJECT_CLA_ERROR_CODES.rejected) return mapped;
  return new MicroserviceError(mapped.message, mapped.statusCode, mapped.code, {
    operation,
    service: SERVICE,
    clientMessage,
    transportFailure: mapped.transportFailure,
  });
}

function toProjectClaGroupProject(project: EasyClaGroupProject): ProjectClaGroupProject {
  return {
    projectSfid: project.project_sfid ?? '',
    projectName: project.project_name ?? '',
    repositoriesCount: project.repositories_count ?? 0,
  };
}

export function toProjectClaGroup(group: EasyClaGroupSummary): ProjectClaGroup {
  return {
    claGroupId: group.cla_group_id ?? '',
    claGroupName: group.cla_group_name ?? '',
    claGroupDescription: group.cla_group_description ?? '',
    foundationLevelCla: group.foundationLevelCLA ?? false,
    foundationSfid: group.foundation_sfid ?? '',
    foundationName: group.foundation_name ?? '',
    iclaEnabled: group.icla_enabled ?? false,
    cclaEnabled: group.ccla_enabled ?? false,
    cclaRequiresIcla: group.ccla_requires_icla ?? false,
    templateId: group.template_id ?? '',
    customTemplate: !group.template_id,
    repositoriesCount: group.repositories_count ?? 0,
    totalSignatures: group.total_signatures ?? 0,
    setupCompletionPct: group.setup_completion_pct ?? 0,
    projects: (group.project_list ?? []).map(toProjectClaGroupProject),
  };
}

function toGithubConnectionStatus(status: string | undefined): ProjectGithubConnectionStatus {
  return GITHUB_CONNECTION_STATUSES.find((known) => known === status) ?? 'no_connection';
}

function toRepositoryOwnership(repositoryProjectSfid: string | undefined, projectSfid: string): ProjectGithubRepositoryOwnership {
  if (!repositoryProjectSfid) return 'available';
  return repositoryProjectSfid === projectSfid ? 'this-project' : 'other-project';
}

export function toProjectGithubRepository(repository: EasyClaProjectGithubRepository, projectSfid: string): ProjectGithubRepository {
  const ownership = toRepositoryOwnership(repository.project_id, projectSfid);
  const githubId = repository.repository_github_id ?? 0;
  return {
    repositoryId: repository.repository_id ?? '',
    githubId: Number.isSafeInteger(githubId) && githubId > 0 ? String(githubId) : '',
    name: repository.repository_name ?? '',
    enforced: repository.enabled ?? false,
    reachable: repository.connection_status !== 'connection_failure',
    ownership,
    claGroupId: ownership === 'this-project' && repository.cla_group_id ? repository.cla_group_id : null,
  };
}

export function toGithubConfigureUrl(url: string | null | undefined): string | null {
  if (!url || !isHttpsUrl(url)) return null;
  const parsed = new URL(url);
  return parsed.hostname === 'github.com' ? parsed.toString() : null;
}

export function toProjectGithubOrganization(org: EasyClaProjectGithubOrganization, projectSfid: string): ProjectGithubOrganization {
  const connectionStatus = toGithubConnectionStatus(org.connection_status);
  const repositories = (org.repositories ?? []).map((repository) => toProjectGithubRepository(repository, projectSfid));
  return {
    organizationName: org.github_organization_name ?? '',
    installed: connectionStatus !== 'no_connection',
    connectionStatus,
    autoEnabled: org.auto_enabled ?? false,
    autoEnabledClaGroupId: org.autoEnableCLAGroupID ?? '',
    autoEnabledClaGroupName: org.autoEnabledCLAGroupName ?? '',
    branchProtectionEnabled: org.branchProtectionEnabled ?? false,
    repositoryCount: repositories.length,
    configureUrl: toGithubConfigureUrl(org.installationURL),
    repositories,
  };
}

export function toProjectGitlabRepository(repository: EasyClaProjectGitlabRepository, projectSfid: string): ProjectGitlabRepository {
  const ownership = toRepositoryOwnership(repository.project_id, projectSfid);
  const gitlabId = repository.repository_gitlab_id ?? 0;
  const url = repository.repository_url ?? '';
  return {
    gitlabId: Number.isSafeInteger(gitlabId) && gitlabId > 0 ? String(gitlabId) : '',
    name: repository.repository_name ?? '',
    url: isHttpsUrl(url) && new URL(url).hostname === 'gitlab.com' ? url : '',
    enforced: repository.enabled ?? false,
    reachable: repository.connection_status !== 'connection_failure',
    ownership,
    claGroupId: ownership === 'this-project' && repository.cla_group_id ? repository.cla_group_id : null,
  };
}

export function toProjectGitlabGroup(org: EasyClaProjectGitlabOrganization, projectSfid: string, canInstall: boolean): ProjectGitlabGroup {
  const connectionStatus = toGithubConnectionStatus(org.connection_status);
  const ownedByProject = org.project_sfid === projectSfid;
  const fullPath = org.organization_full_path ?? '';
  const groupId = org.organization_external_id ?? 0;
  // A sibling project's group is listed for context only; its repositories are that project's to manage.
  const repositories = ownedByProject ? (org.repositories ?? []).map((repository) => toProjectGitlabRepository(repository, projectSfid)) : [];
  return {
    groupId: Number.isSafeInteger(groupId) && groupId > 0 ? groupId : 0,
    fullPath,
    url: gitlabGroupUrl(fullPath),
    installed: connectionStatus !== 'no_connection',
    connectionStatus,
    autoEnabled: org.auto_enabled ?? false,
    autoEnabledClaGroupId: ownedByProject ? (org.auto_enable_cla_group_id ?? '') : '',
    autoEnabledClaGroupName: ownedByProject ? (org.auto_enabled_cla_group_name ?? '') : '',
    branchProtectionEnabled: org.branch_protection_enabled ?? false,
    repositoryCount: (org.repositories ?? []).length,
    ownedByProject,
    installUrl: canInstall && ownedByProject ? toGitlabInstallUrl(org.installation_url) : null,
    repositories,
  };
}

export function toProjectGerritInstance(gerrit: EasyClaGerrit, projectSfid: string): ProjectGerritInstance {
  const url = typeof gerrit.gerritUrl === 'string' ? gerrit.gerritUrl : '';
  const repoList = gerrit['gerrit-repo-list'];
  return {
    gerritId: gerrit.gerritId ?? '',
    name: typeof gerrit.gerritName === 'string' ? gerrit.gerritName : '',
    url: isHttpsUrl(url) ? url : '',
    ownedByProject: gerrit.projectSFID === projectSfid,
    repositoriesReadable: isRecord(repoList),
    repositories: (repoList?.repos ?? [])
      .filter((repository) => typeof repository?.name === 'string' && repository.name !== '')
      .map((repository) => ({ name: repository.name ?? '', claEnabled: repository.claEnabled === true })),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isWellFormedClaGroupList(upstream: unknown): upstream is EasyClaGroupSummaryList | null {
  if (upstream === null) return true;
  if (!isRecord(upstream) || !Array.isArray(upstream['list'])) return false;

  return upstream['list'].every((group: unknown) => {
    if (!isRecord(group)) return false;
    if (typeof group['cla_group_id'] !== 'string' || group['cla_group_id'] === '') return false;
    const projects = group['project_list'];
    return projects === undefined || projects === null || (Array.isArray(projects) && projects.every(isRecord));
  });
}

function isWellFormedFoundationMappingList(upstream: unknown): upstream is EasyClaFoundationMappingList {
  if (!isRecord(upstream) || !Array.isArray(upstream['list'])) return false;

  return upstream['list'].every((foundation: unknown) => {
    if (!isRecord(foundation) || !Array.isArray(foundation['cla_groups'])) return false;
    return foundation['cla_groups'].every((group: unknown) => {
      if (!isRecord(group)) return false;
      const projects = group['project_sfid_list'];
      return Array.isArray(projects) && projects.every((sfid: unknown) => typeof sfid === 'string');
    });
  });
}

function isWellFormedGithubOrganizationList(upstream: unknown): upstream is EasyClaProjectGithubOrganizationList | null {
  if (upstream === null) return true;
  if (!isRecord(upstream) || !Array.isArray(upstream['list'])) return false;

  return upstream['list'].every((org: unknown) => {
    if (!isRecord(org)) return false;
    if (typeof org['github_organization_name'] !== 'string' || org['github_organization_name'] === '') return false;
    const repositories = org['repositories'];
    return repositories === undefined || repositories === null || (Array.isArray(repositories) && repositories.every(isWellFormedGithubRepository));
  });
}

function isWellFormedGithubRepository(repository: unknown): boolean {
  return isRecord(repository) && typeof repository['repository_name'] === 'string' && repository['repository_name'] !== '';
}

function acsForbidden(operation: string, message: string): MicroserviceError {
  return new MicroserviceError(message, 403, PROJECT_CLA_ERROR_CODES.forbidden, {
    operation,
    service: SERVICE,
    clientMessage: PROJECT_CLA_ERROR_MESSAGES.forbidden,
  });
}

function isWellFormedGitlabOrganizationList(upstream: unknown): upstream is EasyClaProjectGitlabOrganizationList | null {
  if (upstream === null) return true;
  if (!isRecord(upstream)) return false;
  const list = upstream['list'];
  if (list === undefined || list === null) return true;
  if (!Array.isArray(list)) return false;

  return list.every((org: unknown) => {
    if (!isRecord(org)) return false;
    const fullPath = org['organization_full_path'];
    if (fullPath !== undefined && fullPath !== null && typeof fullPath !== 'string') return false;
    const repositories = org['repositories'];
    return repositories === undefined || repositories === null || (Array.isArray(repositories) && repositories.every(isRecord));
  });
}

function isWellFormedGerritList(upstream: unknown): upstream is EasyClaGerritList | null {
  if (upstream === null) return true;
  if (!isRecord(upstream)) return false;
  const list = upstream['list'];
  if (list === undefined || list === null) return true;
  if (!Array.isArray(list)) return false;

  return list.every((gerrit: unknown) => {
    if (!isRecord(gerrit)) return false;
    if (typeof gerrit['gerritId'] !== 'string' || gerrit['gerritId'] === '') return false;
    const repoList = gerrit['gerrit-repo-list'];
    if (repoList === undefined || repoList === null) return true;
    if (!isRecord(repoList)) return false;
    const repos = repoList['repos'];
    return repos === undefined || repos === null || (Array.isArray(repos) && repos.every(isRecord));
  });
}

export function toProjectIclaSignature(row: EasyClaIclaSignature): ProjectIclaSignature {
  const invalidated = row.signatureApproved === false || !!row.invalidatedAt;
  return {
    signatureId: row.signature_id ?? '',
    userId: row.user_id ?? '',
    lfUsername: row.lf_username ?? '',
    githubUsername: row.github_username ?? '',
    gitlabUsername: row.gitlab_username ?? '',
    name: row.user_name ?? '',
    docusignName: row.userDocusignName ?? '',
    email: row.user_email ?? '',
    signedOn: row.signed_on || row.userDocusignDateSigned || '',
    status: invalidated ? 'invalidated' : 'active',
    invalidatedAt: invalidated ? row.invalidatedAt || null : null,
    invalidatedBy: invalidated ? row.invalidatedBy || null : null,
    invalidationReason: invalidated ? iclaInvalidationReasonText(row.invalidationNote, row.invalidationReason) : null,
  };
}

function isWellFormedIclaSignatureList(upstream: unknown): upstream is EasyClaIclaSignatureList {
  if (!isRecord(upstream)) return false;
  const list = upstream['list'];
  const lastKey = upstream['lastKeyScanned'];
  return (list === undefined || list === null || (Array.isArray(list) && list.every(isRecord))) && (lastKey === undefined || typeof lastKey === 'string');
}

function trimmedText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function toProjectCclaManager(user: EasyClaSignatureAclUser): ProjectCclaManager {
  const lfUsername = trimmedText(user.lfUsername);
  return { name: trimmedText(user.username) || lfUsername, lfUsername, email: trimmedText(user.lfEmail) };
}

export function toProjectCclaSignature(row: EasyClaCclaSignature): ProjectCclaSignature {
  const acl: unknown[] = Array.isArray(row.signatureACL) ? row.signatureACL : [];
  return {
    signatureId: trimmedText(row.signatureID),
    companyId: trimmedText(row.signatureReferenceID),
    companyName: trimmedText(row.signingEntityName) || trimmedText(row.companyName) || trimmedText(row.signatureReferenceName),
    signedOn: trimmedText(row.signedOn) || trimmedText(row.userDocusignDateSigned) || trimmedText(row.signatureCreated),
    managers: acl
      .filter((user): user is EasyClaSignatureAclUser => isRecord(user))
      .map(toProjectCclaManager)
      .filter((manager) => manager.name !== '' || manager.email !== ''),
    approvalCriteria: cclaApprovalCriteriaFrom({
      domain: row.domainApprovalList,
      email: row.emailApprovalList,
      'github-org': row.githubOrgApprovalList,
      'github-username': row.githubUsernameApprovalList,
      'gitlab-group': row.gitlabOrgApprovalList,
      'gitlab-username': row.gitlabUsernameApprovalList,
    }),
  };
}

function isActiveCcla(row: EasyClaCclaSignature): boolean {
  return row.signatureType === 'ccla' && row.signatureSigned === true && row.signatureApproved === true;
}

function isWellFormedCclaSignatureList(upstream: unknown): upstream is EasyClaCclaSignatureList {
  if (!isRecord(upstream)) return false;
  const signatures = upstream['signatures'];
  const lastKey = upstream['lastKeyScanned'];
  return (
    (signatures === undefined || signatures === null || (Array.isArray(signatures) && signatures.every(isRecord))) &&
    (lastKey === undefined || typeof lastKey === 'string')
  );
}

export function toProjectCclaContributor(row: EasyClaCorporateContributor): ProjectCclaContributor {
  return {
    signatureId: trimmedText(row.signatureID),
    name: trimmedText(row.name),
    lfUsername: trimmedText(row.linux_foundation_id),
    githubUsername: trimmedText(row.github_id),
    gitlabUsername: trimmedText(row.gitlab_id),
    email: trimmedText(row.email),
    signedOn: trimmedText(row.userDocusignDateSigned) || trimmedText(row.timestamp),
  };
}

function isApprovedCclaContributor(row: EasyClaCorporateContributor): boolean {
  return row.signatureSigned === true && row.signatureApproved !== false;
}

function incompleteContributorsCsv(operation: string, reason: string): MicroserviceError {
  return new MicroserviceError(`Failed to export project CCLA contributors: ${reason}`, 502, PROJECT_CLA_ERROR_CODES.unavailable, {
    operation,
    service: SERVICE,
    clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable,
  });
}

function approvedCclaContributors(rows: EasyClaCorporateContributor[]): ProjectCclaContributor[] {
  return rows
    .filter(isApprovedCclaContributor)
    .map(toProjectCclaContributor)
    .filter((contributor) => contributor.signatureId !== '');
}

function isWellFormedCorporateContributorList(upstream: unknown): upstream is EasyClaCorporateContributorList {
  if (!isRecord(upstream)) return false;
  const list = upstream['list'];
  const nextKey = upstream['nextKey'];
  return (list === undefined || list === null || (Array.isArray(list) && list.every(isRecord))) && (nextKey === undefined || typeof nextKey === 'string');
}

export function projectClaActivityScope(projectSfid: string, summaries: readonly EasyClaGroupSummary[]): ProjectClaActivityScope {
  return summaries.some((group) => group.foundation_sfid === projectSfid) ? 'foundation' : 'cla-group';
}

export function claGroupEventsProjectSfid(projectSfid: string, summary: EasyClaGroupSummary): string | null {
  const enrolled = (summary.project_list ?? []).map((project) => trimmedText(project.project_sfid)).filter((sfid) => sfid !== '');
  if (enrolled.includes(projectSfid)) return projectSfid;
  return enrolled[0] ?? null;
}

function activityPageParams(query: ProjectClaActivityQuery): URLSearchParams {
  const params = new URLSearchParams({ pageSize: String(PROJECT_CLA_ACTIVITY_PAGE_SIZE) });
  if (query.searchTerm) params.set('searchTerm', query.searchTerm);
  if (query.nextKey) params.set('nextKey', query.nextKey);
  return params;
}

function activityActor(row: EasyClaEvent): string {
  return trimmedText(row.UserName) || trimmedText(row.LfUsername);
}

function activityProjectName(row: EasyClaEvent): string {
  return trimmedText(row.EventProjectName) || trimmedText(row.EventProjectSFName);
}

export function toProjectClaActivityEntry(row: EasyClaEvent): ProjectClaActivityEntry | null {
  const id = trimmedText(row.EventID);
  if (!id) return null;
  return {
    id,
    when: trimmedText(row.EventTime),
    actor: activityActor(row) || null,
    summary: trimmedText(row.EventSummary),
    companyName: trimmedText(row.EventCompanyName),
    projectName: activityProjectName(row),
    claGroupName: trimmedText(row.EventCLAGroupName),
  };
}

function toProjectClaActivityCsvRow(row: EasyClaEvent, withClaGroup: boolean): string[] {
  const cells = [trimmedText(row.EventTime), trimmedText(row.EventData), activityActor(row), trimmedText(row.EventCompanyName), activityProjectName(row)];
  return withClaGroup ? [...cells, trimmedText(row.EventCLAGroupName)] : cells;
}

function projectClaActivityCsvName(projectSfid: string, scope: ProjectClaActivityScope, summaries: readonly EasyClaGroupSummary[]): string {
  if (scope === 'foundation') return trimmedText(summaries.find((group) => group.foundation_sfid === projectSfid)?.foundation_name);
  return summaries.length === 1 ? trimmedText(summaries[0].cla_group_name) : '';
}

export function projectClaActivityCsv(rows: readonly EasyClaEvent[], scope: ProjectClaActivityScope): Buffer {
  const withClaGroup = scope === 'foundation';
  const header = withClaGroup ? [...PROJECT_CLA_ACTIVITY_CSV_HEADER, PROJECT_CLA_ACTIVITY_CSV_CLA_GROUP_COLUMN] : [...PROJECT_CLA_ACTIVITY_CSV_HEADER];
  const csv = rowsToCsv([header, ...rows.map((row) => toProjectClaActivityCsvRow(row, withClaGroup))]);
  return Buffer.from(`\ufeff${csv}`, 'utf8');
}

function isWellFormedEventList(upstream: unknown): upstream is EasyClaEventList & { Events: EasyClaEvent[] } {
  if (!isRecord(upstream)) return false;
  const events = upstream['Events'];
  const nextKey = upstream['NextKey'];
  return Array.isArray(events) && events.every(isRecord) && (nextKey === undefined || nextKey === null || typeof nextKey === 'string');
}

function incompleteActivityCsv(operation: string, reason: string): MicroserviceError {
  return new MicroserviceError(`Failed to export project EasyCLA activity: ${reason}`, 502, PROJECT_CLA_ERROR_CODES.unavailable, {
    operation,
    service: SERVICE,
    clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable,
  });
}

function httpsDownloadUrl(url: unknown, operation: string): ProjectClaDownloadLink {
  if (typeof url !== 'string' || !isHttpsUrl(url)) {
    throw new MicroserviceError('Failed to fetch the signed CLA download: malformed response from upstream', 502, PROJECT_CLA_ERROR_CODES.unavailable, {
      operation,
      service: SERVICE,
      clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable,
    });
  }
  return { url };
}

export class ProjectClaService {
  private readonly projectService = new ProjectService();
  private readonly projectClaAccessService = new ProjectClaAccessService();

  public async resolveProjectSfid(req: Request, projectUid: string): Promise<string> {
    const sfid = await this.projectService.getProjectSfidByUid(req, projectUid);
    if (!sfid || !SALESFORCE_ID_PATTERN.test(sfid)) {
      logger.warning(req, 'resolve_project_cla_sfid', 'Project has no usable Salesforce id for EasyCLA', {
        project_uid: projectUid,
        has_sfid: Boolean(sfid),
      });
      throw new ResourceNotFoundError('EasyCLA project', projectUid, {
        operation: 'resolve_project_cla_sfid',
        service: SERVICE,
        code: PROJECT_CLA_ERROR_CODES.projectUnavailable,
      });
    }
    return sfid;
  }

  public async listClaGroups(req: Request, projectSfid: string): Promise<ProjectClaGroup[]> {
    return (await this.listAllClaGroupSummaries(req, projectSfid, true)).map(toProjectClaGroup);
  }

  public async getClaGroupDetail(req: Request, summary: EasyClaGroupSummary): Promise<ProjectClaGroupDetail> {
    const group = toProjectClaGroup(summary);
    const [templateName, isLfStaff] = await Promise.all([this.getTemplateName(req, group.templateId), this.projectClaAccessService.isLfStaff(req)]);
    return {
      ...group,
      templateName,
      iclaPdfUrl: isLfStaff && isHttpsUrl(summary.icla_pdf_url) ? (summary.icla_pdf_url ?? null) : null,
      cclaPdfUrl: isLfStaff && isHttpsUrl(summary.ccla_pdf_url) ? (summary.ccla_pdf_url ?? null) : null,
    };
  }

  /**
   * The project's CLA Groups for the list page: EasyCLA's list, and the CLA Groups filed under the project that the list
   * leaves out. EasyCLA builds its list from its own project summary, which does not show every project. A CLA Group left out
   * is read through its projects. The extra reads are best effort: when they fail, that CLA Group is not added and a warning
   * is logged, so the page never shows less than EasyCLA's list.
   */
  public async listAllClaGroupSummaries(req: Request, projectSfid: string, fresh: boolean = false): Promise<EasyClaGroupSummary[]> {
    const operation = 'list_all_project_cla_groups';
    const [listed, filed] = await Promise.all([
      this.listClaGroupSummaries(req, projectSfid, fresh),
      this.listClaGroupsFiledUnderOrNone(req, projectSfid, fresh, operation),
    ]);

    const leftOut = filed.filter((group) => group.cla_group_id && !listed.some((known) => isSameClaGroup(known.cla_group_id, group.cla_group_id)));
    const deadline = Date.now() + LEFT_OUT_CLA_GROUPS_TIME_LIMIT_MS;
    const found: EasyClaGroupSummary[] = [];
    for (let start = 0; start < leftOut.length; start += LEFT_OUT_CLA_GROUP_BATCH_SIZE) {
      if (Date.now() >= deadline) {
        logger.warning(req, operation, 'Time limit reached; some CLA Groups the list leaves out were not read', { not_read: leftOut.length - start });
        break;
      }
      const batch = leftOut.slice(start, start + LEFT_OUT_CLA_GROUP_BATCH_SIZE);
      const summaries = await Promise.all(batch.map((group) => this.findClaGroupThroughItsProjects(req, group, fresh, operation, deadline)));
      found.push(...summaries.filter((summary): summary is EasyClaGroupSummary => summary !== null));
    }
    return [...listed, ...found];
  }

  /**
   * One CLA Group of the project, for the membership check, or `null`. EasyCLA's list is read first, so a CLA Group it has
   * costs that one read. Only a CLA Group the list leaves out is looked up in the table of enrolled projects and read through
   * its projects.
   */
  public async findClaGroupSummary(req: Request, projectSfid: string, claGroupId: string, fresh: boolean = false): Promise<EasyClaGroupSummary | null> {
    const operation = 'find_project_cla_group';
    const listed = (await this.listClaGroupSummaries(req, projectSfid, fresh)).find((candidate) => isSameClaGroup(candidate.cla_group_id, claGroupId));
    if (listed) return listed;

    const filed = (await this.listClaGroupsFiledUnderOrNone(req, projectSfid, fresh, operation)).find((group) =>
      isSameClaGroup(group.cla_group_id, claGroupId)
    );
    return filed ? this.findClaGroupThroughItsProjects(req, filed, fresh, operation, Date.now() + LEFT_OUT_CLA_GROUPS_TIME_LIMIT_MS) : null;
  }

  /**
   * The CLA Groups filed under this project, from the table EasyCLA's own enrollment check reads (`GET /v4/foundation-mapping`).
   * It has the projects the CLA Group list leaves out, and no CLA Group names.
   */
  public async listClaGroupsFiledUnder(req: Request, projectSfid: string, fresh: boolean = false): Promise<EasyClaGroupProjects[]> {
    const operation = 'list_project_cla_groups_filed';
    let upstream: unknown;
    try {
      upstream = await gatewayFetch<unknown>(req, `${claServiceBaseUrl(SERVICE)}/v4/foundation-mapping?foundationSFID=${encodeURIComponent(projectSfid)}`, {
        operation,
        service: SERVICE,
        errorMessage: 'Failed to fetch the projects enrolled in CLA Groups',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
        bearerToken: isImpersonating(req) ? req.bearerToken : undefined,
        ...(fresh ? { bypassCache: true } : {}),
      });
    } catch (error) {
      throw toProjectClaError(error, operation);
    }

    if (!isWellFormedFoundationMappingList(upstream)) {
      throw new MicroserviceError(
        'Failed to fetch the projects enrolled in CLA Groups: malformed response from upstream',
        502,
        PROJECT_CLA_ERROR_CODES.unavailable,
        {
          operation,
          service: SERVICE,
          clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable,
        }
      );
    }

    return (upstream.list ?? []).flatMap((foundation) => foundation.cla_groups ?? []);
  }

  /** `fresh` skips the gateway cache, for a read that must see a CLA Group created a moment ago. */
  public async listClaGroupSummaries(req: Request, projectSfid: string, fresh: boolean = false): Promise<EasyClaGroupSummary[]> {
    const operation = 'list_project_cla_groups';
    let upstream: unknown;
    try {
      upstream = await gatewayFetch<unknown>(req, `${claServiceBaseUrl(SERVICE)}/v4/foundation/${encodeURIComponent(projectSfid)}/cla-groups`, {
        operation,
        service: SERVICE,
        errorMessage: 'Failed to fetch project CLA groups',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
        bearerToken: isImpersonating(req) ? req.bearerToken : undefined,
        ...(fresh ? { bypassCache: true } : {}),
      });
    } catch (error) {
      throw toProjectClaError(error, operation);
    }

    if (!isWellFormedClaGroupList(upstream)) {
      throw new MicroserviceError('Failed to fetch project CLA groups: malformed response from upstream', 502, PROJECT_CLA_ERROR_CODES.unavailable, {
        operation,
        service: SERVICE,
        clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable,
      });
    }

    return upstream?.list ?? [];
  }

  public async listGithubOrganizations(req: Request, projectSfid: string): Promise<ProjectGithubOrganization[]> {
    const operation = 'list_project_github_organizations';
    let upstream: unknown;
    try {
      upstream = await gatewayFetch<unknown>(req, this.githubOrganizationsUrl(projectSfid), {
        operation,
        service: SERVICE,
        errorMessage: 'Failed to fetch project GitHub organizations',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
        bearerToken: isImpersonating(req) ? req.bearerToken : undefined,
        bypassCache: true,
      });
    } catch (error: unknown) {
      throw toProjectClaError(error, operation);
    }

    if (!isWellFormedGithubOrganizationList(upstream)) {
      throw new MicroserviceError('Failed to fetch project GitHub organizations: malformed response from upstream', 502, PROJECT_CLA_ERROR_CODES.unavailable, {
        operation,
        service: SERVICE,
        clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable,
      });
    }

    return (upstream?.list ?? []).map((org) => toProjectGithubOrganization(org, projectSfid));
  }

  public async addGithubOrganization(req: Request, projectSfid: string, organizationName: string): Promise<ProjectGithubOrganization> {
    const operation = 'add_project_github_organization';
    let upstream: EasyClaGithubOrganization | null;
    try {
      upstream = await gatewayFetch<EasyClaGithubOrganization>(req, this.githubOrganizationsUrl(projectSfid), {
        operation,
        service: SERVICE,
        method: 'POST',
        body: { organizationName, autoEnabled: false, branchProtectionEnabled: false },
        errorMessage: 'Failed to add project GitHub organization',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
      });
    } catch (error: unknown) {
      throw toProjectClaError(error, operation);
    }

    const installed = (upstream?.organizationInstallationID ?? 0) > 0;
    return {
      organizationName: upstream?.organizationName || organizationName,
      installed,
      connectionStatus: installed ? 'connected' : 'no_connection',
      autoEnabled: upstream?.autoEnabled ?? false,
      autoEnabledClaGroupId: '',
      autoEnabledClaGroupName: '',
      branchProtectionEnabled: upstream?.branchProtectionEnabled ?? false,
      repositoryCount: 0,
      configureUrl: null,
      repositories: [],
    };
  }

  public async enforceGithubRepositories(req: Request, projectSfid: string, claGroupId: string, organizationName: string, githubIds: string[]): Promise<void> {
    await this.writeGithub(
      req,
      'enforce_project_github_repositories',
      'Failed to enforce CLA on GitHub repositories',
      `${this.githubProjectUrl(projectSfid)}/repositories`,
      {
        method: 'POST',
        body: { github_organization_name: organizationName, cla_group_id: claGroupId, repository_github_ids: githubIds },
      }
    );
  }

  public async unenforceGithubRepository(req: Request, projectSfid: string, repositoryId: string): Promise<void> {
    await this.writeGithub(
      req,
      'unenforce_project_github_repository',
      'Failed to unenforce CLA on a GitHub repository',
      `${this.githubProjectUrl(projectSfid)}/repositories/${encodeURIComponent(repositoryId)}`,
      { method: 'DELETE' }
    );
  }

  public async updateGithubOrganizationConfig(
    req: Request,
    projectSfid: string,
    claGroupId: string,
    organizationName: string,
    config: ProjectGithubOrganizationConfig
  ): Promise<void> {
    const operation = 'update_project_github_organization_config';
    const organization = await this.findGithubOrganization(req, projectSfid, organizationName, operation);
    // Turning auto-enable on is what points it at this CLA Group. Saving other settings keeps the group it already has.
    const autoEnabledClaGroupId = config.autoEnabled && !organization.autoEnabled ? claGroupId : organization.autoEnabledClaGroupId || claGroupId;
    await this.writeGithub(
      req,
      operation,
      'Failed to update GitHub organization settings',
      `${this.githubOrganizationsUrl(projectSfid)}/${encodeURIComponent(organization.organizationName)}/config`,
      {
        method: 'PUT',
        body: { autoEnabled: config.autoEnabled, autoEnabledClaGroupID: autoEnabledClaGroupId, branchProtectionEnabled: config.branchProtectionEnabled },
      }
    );
  }

  public async disassociateGithubOrganization(req: Request, projectSfid: string, organizationName: string): Promise<void> {
    const operation = 'disassociate_project_github_organization';
    const organization = await this.findGithubOrganization(req, projectSfid, organizationName, operation);
    const block = githubOrgDisassociateBlock(organization.repositories);
    if (block) {
      throw new MicroserviceError('GitHub organization still has enforced repositories', 409, PROJECT_CLA_ERROR_CODES.orgHasEnforcedRepositories, {
        operation,
        service: SERVICE,
        clientMessage: block,
      });
    }

    await this.writeGithub(
      req,
      operation,
      'Failed to disassociate GitHub organization',
      `${this.githubOrganizationsUrl(projectSfid)}/${encodeURIComponent(organization.organizationName)}`,
      { method: 'DELETE' }
    );
  }

  public async listGitlabGroups(req: Request, projectSfid: string): Promise<ProjectGitlabGroup[]> {
    const operation = 'list_project_gitlab_groups';
    const permissions = await this.projectClaAccessService.gitlabGroupPermissions(req, projectSfid);
    if (!permissions.view) {
      throw acsForbidden(operation, 'Failed to fetch project GitLab groups: ACS does not allow viewing GitLab groups');
    }

    const groups = await this.fetchGitlabOrganizations(req, projectSfid, operation);
    const canInstall = permissions.create && !isImpersonating(req);
    return groups.map((org) => toProjectGitlabGroup(org, projectSfid, canInstall));
  }

  public async addGitlabGroup(req: Request, projectSfid: string, fullPath: string): Promise<ProjectGitlabGroup> {
    const operation = 'add_project_gitlab_group';
    if (!(await this.projectClaAccessService.canConnectGitlabGroups(req, projectSfid))) {
      throw acsForbidden(operation, 'Failed to add project GitLab group: ACS does not allow connecting GitLab groups');
    }

    let groups: EasyClaProjectGitlabOrganization[];
    try {
      groups = await this.fetchGitlabOrganizations(req, projectSfid, operation);
    } catch (error: unknown) {
      if (error instanceof MicroserviceError && error.statusCode === 504) {
        throw new MicroserviceError(error.message, 502, PROJECT_CLA_ERROR_CODES.unavailable, {
          operation,
          service: SERVICE,
          clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable,
        });
      }
      throw error;
    }

    const existing = groups.find((org) => org.project_sfid === projectSfid && isSameGitlabGroupPath(org.organization_full_path ?? '', fullPath));
    if (existing) {
      return toProjectGitlabGroup(existing, projectSfid, true);
    }

    let upstream: unknown;
    try {
      upstream = await gatewayFetch<unknown>(req, this.gitlabOrganizationsUrl(projectSfid), {
        operation,
        service: SERVICE,
        method: 'POST',
        body: { organization_full_path: fullPath, auto_enabled: false, branch_protection_enabled: false },
        errorMessage: 'Failed to add project GitLab group',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
      });
    } catch (error: unknown) {
      throw toGitlabGroupError(error, operation);
    }

    const group = this.gitlabListFrom(upstream, operation).find(
      (org) => org.project_sfid === projectSfid && isSameGitlabGroupPath(org.organization_full_path ?? '', fullPath)
    );
    if (!group) {
      throw new MicroserviceError(
        'Failed to add project GitLab group: the group is missing from the project in the upstream answer',
        502,
        PROJECT_CLA_ERROR_CODES.unavailable,
        {
          operation,
          service: SERVICE,
          clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable,
        }
      );
    }
    return toProjectGitlabGroup(group, projectSfid, true);
  }

  public async listGerritInstances(req: Request, projectSfid: string, claGroupId: string): Promise<ProjectGerritInstance[]> {
    const operation = 'list_project_gerrit_instances';
    const permissions = await this.projectClaAccessService.gerritInstancePermissions(req, projectSfid);
    if (!permissions.view) {
      throw acsForbidden(operation, 'Failed to fetch project Gerrit instances: ACS does not allow viewing Gerrit instances');
    }

    let upstream: unknown;
    try {
      upstream = await gatewayFetch<unknown>(req, this.gerritsUrl(projectSfid, claGroupId), {
        operation,
        service: SERVICE,
        errorMessage: 'Failed to fetch project Gerrit instances',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
        bearerToken: isImpersonating(req) ? req.bearerToken : undefined,
        bypassCache: true,
      });
    } catch (error: unknown) {
      throw toGerritInstanceError(error, operation, PROJECT_GERRIT_INSTANCE_COPY.loadFailed);
    }

    if (!isWellFormedGerritList(upstream)) {
      throw new MicroserviceError('Failed to fetch project Gerrit instances: malformed response from upstream', 502, PROJECT_CLA_ERROR_CODES.unavailable, {
        operation,
        service: SERVICE,
        clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable,
      });
    }

    return (upstream?.list ?? []).map((gerrit) => toProjectGerritInstance(gerrit, projectSfid)).filter((instance) => instance.name.trim() !== '');
  }

  public async unlinkGerritInstance(req: Request, projectSfid: string, claGroupId: string, gerritId: string): Promise<void> {
    const operation = 'unlink_project_gerrit_instance';
    const permissions = await this.projectClaAccessService.gerritInstancePermissions(req, projectSfid);
    if (!permissions.remove) {
      throw acsForbidden(operation, 'Failed to unlink project Gerrit instance: ACS does not allow removing Gerrit instances');
    }

    try {
      await gatewayFetch<unknown>(req, `${this.gerritsUrl(projectSfid, claGroupId)}/${encodeURIComponent(gerritId)}`, {
        operation,
        service: SERVICE,
        method: 'DELETE',
        errorMessage: 'Failed to unlink project Gerrit instance',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
        acceptEmptyBody: true,
      });
    } catch (error: unknown) {
      throw toGerritInstanceError(error, operation, PROJECT_GERRIT_INSTANCE_COPY.unlinkFailed);
    }
  }

  public async setGitlabRepositoriesEnforced(req: Request, projectSfid: string, claGroupId: string, gitlabIds: string[], enforced: boolean): Promise<void> {
    const operation = enforced ? 'enforce_project_gitlab_repositories' : 'unenforce_project_gitlab_repositories';
    if (!(await this.projectClaAccessService.hasGitlabPermission(req, projectSfid, 'gitlabRepositoriesUpdate'))) {
      throw acsForbidden(operation, 'Failed to update GitLab repositories: ACS does not allow updating GitLab repositories');
    }

    // EasyCLA updates a repository by its GitLab id alone, so only repositories this project owns are sent.
    const repositories = new Map<string, ProjectGitlabRepository>();
    for (const org of await this.fetchGitlabOrganizations(req, projectSfid, operation)) {
      for (const repository of toProjectGitlabGroup(org, projectSfid, false).repositories) {
        if (repository.gitlabId) repositories.set(repository.gitlabId, repository);
      }
    }

    const ids: number[] = [];
    for (const gitlabId of gitlabIds) {
      const repository = repositories.get(gitlabId);
      if (!repository) {
        throw new ResourceNotFoundError('GitLab repository in this project', gitlabId, { operation, service: SERVICE, code: PROJECT_CLA_ERROR_CODES.notFound });
      }
      const lockReason = githubRepoLockReason(repository, claGroupId);
      if (lockReason) {
        throw new MicroserviceError('GitLab repository is locked by another project or CLA Group', 409, PROJECT_CLA_ERROR_CODES.rejected, {
          operation,
          service: SERVICE,
          clientMessage: lockReason,
        });
      }
      if (repository.enforced !== enforced) ids.push(Number(gitlabId));
    }
    if (ids.length === 0) return;

    await this.writeGitlab(req, operation, 'Failed to update CLA enforcement on GitLab repositories', `${this.gitlabProjectUrl(projectSfid)}/repositories`, {
      method: 'PUT',
      body: enforced ? { cla_group_id: claGroupId, enroll: ids } : { cla_group_id: claGroupId, unenroll: ids },
    });
  }

  public async updateGitlabGroupConfig(
    req: Request,
    projectSfid: string,
    claGroupId: string,
    groupId: number,
    config: ProjectGithubOrganizationConfig
  ): Promise<void> {
    const operation = 'update_project_gitlab_group_config';
    if (!(await this.projectClaAccessService.hasGitlabPermission(req, projectSfid, 'gitlabOrganizationsConfigure'))) {
      throw acsForbidden(operation, 'Failed to update GitLab group settings: ACS does not allow configuring GitLab groups');
    }
    const group = await this.findOwnedGitlabGroup(req, projectSfid, groupId, operation);
    // Turning auto-enable on is what points it at this CLA Group. Saving other settings keeps the group it already has.
    const autoEnabledClaGroupId = config.autoEnabled && !group.autoEnabled ? claGroupId : group.autoEnabledClaGroupId || claGroupId;
    // Settings go through the group's config endpoint: adding the group again would reset them.
    await this.writeGitlab(req, operation, 'Failed to update GitLab group settings', `${this.gitlabProjectUrl(projectSfid)}/group/${groupId}/config`, {
      method: 'PUT',
      body: { auto_enabled: config.autoEnabled, auto_enabled_cla_group_id: autoEnabledClaGroupId, branch_protection_enabled: config.branchProtectionEnabled },
    });
  }

  public async disassociateGitlabGroup(req: Request, projectSfid: string, fullPath: string): Promise<void> {
    const operation = 'disassociate_project_gitlab_group';
    if (!(await this.projectClaAccessService.hasGitlabPermission(req, projectSfid, 'gitlabOrganizationDelete'))) {
      throw acsForbidden(operation, 'Failed to disassociate GitLab group: ACS does not allow removing GitLab groups');
    }
    // Keyed by full path, as PCC is: a group that is not authorized yet has no GitLab id.
    const org = (await this.fetchGitlabOrganizations(req, projectSfid, operation)).find(
      (candidate) => candidate.project_sfid === projectSfid && candidate.organization_full_path === fullPath
    );
    if (!org) {
      throw new ResourceNotFoundError('GitLab group in this project', fullPath, { operation, service: SERVICE, code: PROJECT_CLA_ERROR_CODES.notFound });
    }
    const group = toProjectGitlabGroup(org, projectSfid, false);
    const block = githubOrgDisassociateBlock(group.repositories, PROJECT_GITLAB_GROUP_COPY.disassociateBlocked);
    if (block) {
      throw new MicroserviceError('GitLab group still has enforced repositories', 409, PROJECT_CLA_ERROR_CODES.orgHasEnforcedRepositories, {
        operation,
        service: SERVICE,
        clientMessage: block,
      });
    }
    await this.writeGitlab(
      req,
      operation,
      'Failed to disassociate GitLab group',
      `${this.gitlabProjectUrl(projectSfid)}/organization?organization_full_path=${encodeURIComponent(group.fullPath)}`,
      { method: 'DELETE' }
    );
  }

  public async listIclaSignatures(
    req: Request,
    projectSfid: string,
    claGroupId: string,
    query: ProjectIclaSignatureQuery
  ): Promise<Pick<ProjectIclaSignaturePage, 'signatures' | 'nextKey'>> {
    const operation = 'list_project_icla_signatures';
    if (!(await this.projectClaAccessService.canViewSignatures(req, projectSfid))) {
      throw acsForbidden(operation, 'Failed to fetch project ICLA signatures: ACS does not allow viewing project signatures');
    }

    // signed=true alone keeps invalidated ICLAs; with neither flag EasyCLA returns active ones only.
    const params = new URLSearchParams({ signed: 'true', pageSize: String(PROJECT_ICLA_SIGNATURES_PAGE_SIZE) });
    if (query.searchTerm) params.set('searchTerm', query.searchTerm);
    if (query.nextKey) params.set('nextKey', query.nextKey);

    let upstream: unknown;
    try {
      upstream = await gatewayFetch<unknown>(req, `${this.claGroupUrl(claGroupId)}/icla/signatures?${params.toString()}`, {
        operation,
        service: SERVICE,
        errorMessage: 'Failed to fetch project ICLA signatures',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
        bearerToken: isImpersonating(req) ? req.bearerToken : undefined,
        bypassCache: true,
      });
    } catch (error: unknown) {
      throw toProjectClaError(error, operation);
    }

    if (!isWellFormedIclaSignatureList(upstream)) {
      throw new MicroserviceError('Failed to fetch project ICLA signatures: malformed response from upstream', 502, PROJECT_CLA_ERROR_CODES.unavailable, {
        operation,
        service: SERVICE,
        clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable,
      });
    }

    const signatures = (upstream.list ?? []).map(toProjectIclaSignature).filter((signature) => signature.signatureId !== '' && signature.userId !== '');
    return { signatures, nextKey: upstream.lastKeyScanned || null };
  }

  public async invalidateIcla(req: Request, projectSfid: string, claGroupId: string, userId: string, reason: string): Promise<void> {
    const operation = 'invalidate_project_icla';
    if (!(await this.projectClaAccessService.canViewSignatures(req, projectSfid))) {
      throw acsForbidden(operation, 'Failed to invalidate project ICLA: ACS does not allow viewing project signatures');
    }

    try {
      await gatewayFetch<unknown>(req, `${this.claGroupUrl(claGroupId)}/user/${encodeURIComponent(userId)}/icla`, {
        operation,
        service: SERVICE,
        method: 'PUT',
        body: { note: reason },
        errorMessage: 'Failed to invalidate project ICLA',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
        acceptEmptyBody: true,
      });
    } catch (error: unknown) {
      const mapped = toProjectClaError(error, operation);
      // EasyCLA answers every refusal with a generic 400, including an ICLA that is already invalidated.
      if (mapped instanceof MicroserviceError && mapped.code === PROJECT_CLA_ERROR_CODES.rejected) {
        throw new MicroserviceError(mapped.message, mapped.statusCode, mapped.code, {
          operation,
          service: SERVICE,
          clientMessage: PROJECT_ICLA_SIGNATURE_ERRORS.invalidateRejected,
        });
      }
      throw mapped;
    }
  }

  public async getIclaSignedDocument(req: Request, claGroupId: string, signatureId: string): Promise<ProjectClaDownloadLink> {
    return this.getSignedDocument(req, claGroupId, signatureId, 'get_project_icla_signed_document', 'ICLA signature in this CLA Group', () => true);
  }

  public async getIclaSignedPdfsZip(req: Request, claGroupId: string): Promise<ProjectClaDownloadLink> {
    const operation = 'get_project_icla_signed_pdfs';
    await this.requireLfStaff(req, operation);
    const upstream = await this.fetchDownload<EasyClaUrlObject>(req, operation, `${this.signaturesProjectUrl(claGroupId)}/icla/pdfs`);
    return httpsDownloadUrl(upstream?.url, operation);
  }

  public async getIclaSignaturesCsv(req: Request, claGroupId: string): Promise<Buffer> {
    const operation = 'get_project_icla_signatures_csv';
    await this.requireLfStaff(req, operation);
    return this.fetchCsv(req, operation, 'Failed to export project ICLA signatures', `${this.signaturesProjectUrl(claGroupId)}/icla/csv`);
  }

  public async listCclaSignatures(
    req: Request,
    projectSfid: string,
    claGroupId: string,
    query: ProjectCclaSignatureQuery
  ): Promise<Pick<ProjectCclaSignaturePage, 'signatures' | 'nextKey'>> {
    const operation = 'list_project_ccla_signatures';
    if (!(await this.projectClaAccessService.canViewSignatures(req, projectSfid))) {
      throw acsForbidden(operation, 'Failed to fetch project CCLA signatures: ACS does not allow viewing project signatures');
    }

    const params = new URLSearchParams({
      signatureType: 'ccla',
      claType: 'ccla',
      signed: 'true',
      approved: 'true',
      pageSize: String(PROJECT_CCLA_SIGNATURES_PAGE_SIZE),
    });
    if (query.searchTerm) params.set('searchTerm', query.searchTerm);
    if (query.nextKey) params.set('nextKey', query.nextKey);

    let upstream: unknown;
    try {
      upstream = await gatewayFetch<unknown>(req, `${this.signaturesProjectUrl(claGroupId)}?${params.toString()}`, {
        operation,
        service: SERVICE,
        errorMessage: 'Failed to fetch project CCLA signatures',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
        bearerToken: isImpersonating(req) ? req.bearerToken : undefined,
        bypassCache: true,
      });
    } catch (error: unknown) {
      throw toProjectClaError(error, operation);
    }

    if (!isWellFormedCclaSignatureList(upstream)) {
      throw new MicroserviceError('Failed to fetch project CCLA signatures: malformed response from upstream', 502, PROJECT_CLA_ERROR_CODES.unavailable, {
        operation,
        service: SERVICE,
        clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable,
      });
    }

    const signatures = (upstream.signatures ?? [])
      .filter(isActiveCcla)
      .map(toProjectCclaSignature)
      .filter((signature) => signature.signatureId !== '');
    return { signatures, nextKey: upstream.lastKeyScanned || null };
  }

  public async listCclaContributors(
    req: Request,
    projectSfid: string,
    claGroupId: string,
    companyId: string
  ): Promise<Pick<ProjectCclaContributorList, 'contributors' | 'truncated'>> {
    const operation = 'list_project_ccla_contributors';
    if (!(await this.projectClaAccessService.canViewSignatures(req, projectSfid))) {
      throw acsForbidden(operation, 'Failed to fetch project CCLA contributors: ACS does not allow viewing project signatures');
    }

    const upstream = await this.fetchCclaContributorPage(req, operation, claGroupId, companyId);
    return { contributors: approvedCclaContributors(upstream.list ?? []), truncated: !!upstream.nextKey };
  }

  public async getCclaSignedDocument(req: Request, claGroupId: string, signatureId: string): Promise<ProjectClaDownloadLink> {
    return this.getSignedDocument(
      req,
      claGroupId,
      signatureId,
      'get_project_ccla_signed_document',
      'CCLA signature in this CLA Group',
      (record) => record.signatureType === 'ccla'
    );
  }

  public async getCclaSignedPdfsZip(req: Request, claGroupId: string): Promise<ProjectClaDownloadLink> {
    const operation = 'get_project_ccla_signed_pdfs';
    await this.requireLfStaff(req, operation);
    const upstream = await this.fetchDownload<EasyClaUrlObject>(req, operation, `${this.signaturesProjectUrl(claGroupId)}/ccla/pdfs`);
    return httpsDownloadUrl(upstream?.url, operation);
  }

  public async getCclaSignaturesCsv(req: Request, claGroupId: string): Promise<Buffer> {
    const operation = 'get_project_ccla_signatures_csv';
    await this.requireLfStaff(req, operation);
    return this.fetchCsv(req, operation, 'Failed to export project CCLA signatures', `${this.signaturesProjectUrl(claGroupId)}/ccla/csv`);
  }

  public async getCclaContributorsCsv(req: Request, claGroupId: string, companyId: string): Promise<Buffer> {
    const operation = 'get_project_ccla_contributors_csv';
    await this.requireLfStaff(req, operation);

    const rows: EasyClaCorporateContributor[] = [];
    let nextKey: string | undefined;
    for (let page = 0; ; page++) {
      if (page === PROJECT_CCLA_CONTRIBUTORS_CSV_MAX_PAGES) {
        throw incompleteContributorsCsv(operation, 'too many pages from upstream');
      }
      const upstream = await this.fetchCclaContributorPage(req, operation, claGroupId, companyId, nextKey);
      rows.push(...(upstream.list ?? []));
      if (!upstream.nextKey) break;
      if (upstream.nextKey === nextKey) {
        throw incompleteContributorsCsv(operation, 'upstream repeated its next key');
      }
      nextKey = upstream.nextKey;
    }

    const csv = rowsToCsv([
      PROJECT_CCLA_CONTRIBUTORS_CSV_HEADER,
      ...approvedCclaContributors(rows).map((contributor) => [
        contributor.name,
        contributor.lfUsername,
        contributor.githubUsername,
        contributor.gitlabUsername,
        contributor.email,
        contributor.signedOn,
      ]),
    ]);
    return Buffer.from(`\ufeff${csv}`, 'utf8');
  }

  public async listProjectActivity(
    req: Request,
    projectSfid: string,
    query: ProjectClaActivityQuery
  ): Promise<Pick<ProjectClaActivityPage, 'scope' | 'entries' | 'nextKey'>> {
    const operation = 'list_project_cla_activity';
    await this.requireEventsView(req, projectSfid, operation);

    const scope = projectClaActivityScope(projectSfid, await this.listClaGroupSummaries(req, projectSfid));
    const upstream = await this.fetchEventsPage(req, operation, this.eventsUrl(scope, projectSfid), activityPageParams(query));
    return { scope, ...this.toActivityPage(req, operation, upstream) };
  }

  public async listClaGroupActivity(
    req: Request,
    projectSfid: string,
    summary: EasyClaGroupSummary,
    query: ProjectClaActivityQuery
  ): Promise<Pick<ProjectClaActivityPage, 'scope' | 'entries' | 'nextKey'>> {
    const operation = 'list_project_cla_group_activity';
    await this.requireEventsView(req, projectSfid, operation);

    const eventsProjectSfid = claGroupEventsProjectSfid(projectSfid, summary);
    if (!eventsProjectSfid) return { scope: 'cla-group', entries: [], nextKey: null };

    const upstream = await this.fetchEventsPage(req, operation, this.eventsUrl('cla-group', eventsProjectSfid), activityPageParams(query));
    return { scope: 'cla-group', ...this.toActivityPage(req, operation, upstream) };
  }

  public async getProjectActivityCsv(req: Request, projectSfid: string): Promise<{ csv: Buffer; name: string }> {
    const operation = 'get_project_cla_activity_csv';
    await this.requireLfStaff(req, operation, PROJECT_CLA_ACTIVITY_ERRORS.staffOnly);

    const summaries = await this.listClaGroupSummaries(req, projectSfid);
    const scope = projectClaActivityScope(projectSfid, summaries);
    const rows = await this.fetchAllEvents(req, operation, this.eventsUrl(scope, projectSfid));
    return { csv: projectClaActivityCsv(rows, scope), name: projectClaActivityCsvName(projectSfid, scope, summaries) };
  }

  public async getClaGroupActivityCsv(req: Request, projectSfid: string, summary: EasyClaGroupSummary): Promise<Buffer> {
    const operation = 'get_project_cla_group_activity_csv';
    await this.requireLfStaff(req, operation, PROJECT_CLA_ACTIVITY_ERRORS.staffOnly);

    const eventsProjectSfid = claGroupEventsProjectSfid(projectSfid, summary);
    const rows = eventsProjectSfid ? await this.fetchAllEvents(req, operation, this.eventsUrl('cla-group', eventsProjectSfid)) : [];
    return projectClaActivityCsv(rows, 'cla-group');
  }

  public async requireLfStaff(req: Request, operation: string, clientMessage: string = PROJECT_ICLA_SIGNATURE_ERRORS.staffOnly): Promise<void> {
    if (!(await this.projectClaAccessService.isLfStaff(req))) {
      throw new MicroserviceError(`${operation}: limited to LF staff`, 403, PROJECT_CLA_ERROR_CODES.forbidden, {
        operation,
        service: SERVICE,
        clientMessage,
      });
    }
  }

  private async requireEventsView(req: Request, projectSfid: string, operation: string): Promise<void> {
    if (!(await this.projectClaAccessService.canViewEvents(req, projectSfid))) {
      throw acsForbidden(operation, 'Failed to fetch project EasyCLA activity: ACS does not allow viewing EasyCLA events');
    }
  }

  private eventsUrl(scope: ProjectClaActivityScope, sfid: string): string {
    return `${claServiceBaseUrl(SERVICE)}/v4/events/${scope === 'foundation' ? 'foundation' : 'project'}/${encodeURIComponent(sfid)}`;
  }

  private async fetchEventsPage(req: Request, operation: string, url: string, params: URLSearchParams): Promise<EasyClaEventList & { Events: EasyClaEvent[] }> {
    let upstream: unknown;
    try {
      upstream = await gatewayFetch<unknown>(req, `${url}?${params.toString()}`, {
        operation,
        service: SERVICE,
        errorMessage: 'Failed to fetch project EasyCLA activity',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
        bearerToken: isImpersonating(req) ? req.bearerToken : undefined,
        bypassCache: true,
      });
    } catch (error: unknown) {
      throw toProjectClaError(error, operation);
    }

    if (!isWellFormedEventList(upstream)) {
      throw new MicroserviceError('Failed to fetch project EasyCLA activity: malformed response from upstream', 502, PROJECT_CLA_ERROR_CODES.unavailable, {
        operation,
        service: SERVICE,
        clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable,
      });
    }
    return upstream;
  }

  private async fetchAllEvents(req: Request, operation: string, url: string): Promise<EasyClaEvent[]> {
    const rows: EasyClaEvent[] = [];
    let nextKey: string | undefined;
    for (let page = 0; ; page++) {
      if (page === PROJECT_CLA_ACTIVITY_CSV_MAX_PAGES) {
        throw incompleteActivityCsv(operation, 'too many pages from upstream');
      }
      const params = new URLSearchParams({ returnAllEvents: 'true' });
      if (nextKey) params.set('nextKey', nextKey);
      const upstream = await this.fetchEventsPage(req, operation, url, params);
      rows.push(...upstream.Events);
      const next = upstream.NextKey || undefined;
      if (!next) break;
      if (next === nextKey) {
        throw incompleteActivityCsv(operation, 'upstream repeated its next key');
      }
      nextKey = next;
    }
    return rows;
  }

  private toActivityPage(
    req: Request,
    operation: string,
    upstream: EasyClaEventList & { Events: EasyClaEvent[] }
  ): Pick<ProjectClaActivityPage, 'entries' | 'nextKey'> {
    const entries: ProjectClaActivityEntry[] = [];
    for (const row of upstream.Events) {
      const entry = toProjectClaActivityEntry(row);
      if (entry) entries.push(entry);
    }
    const skipped = upstream.Events.length - entries.length;
    if (skipped > 0) logger.warning(req, operation, 'skipped EasyCLA events without an event id', { skipped_count: skipped });
    return { entries, nextKey: upstream.NextKey || null };
  }

  private async fetchCclaContributorPage(
    req: Request,
    operation: string,
    claGroupId: string,
    companyId: string,
    nextKey?: string
  ): Promise<EasyClaCorporateContributorList> {
    const params = new URLSearchParams({ companyID: companyId, pageSize: String(PROJECT_CCLA_CONTRIBUTORS_MAX) });
    if (nextKey) params.set('nextKey', nextKey);
    let upstream: unknown;
    try {
      upstream = await gatewayFetch<unknown>(req, `${this.claGroupUrl(claGroupId)}/corporate-contributors?${params.toString()}`, {
        operation,
        service: SERVICE,
        errorMessage: 'Failed to fetch project CCLA contributors',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
        bearerToken: isImpersonating(req) ? req.bearerToken : undefined,
        bypassCache: true,
      });
    } catch (error: unknown) {
      throw toProjectClaError(error, operation);
    }

    if (!isWellFormedCorporateContributorList(upstream)) {
      throw new MicroserviceError('Failed to fetch project CCLA contributors: malformed response from upstream', 502, PROJECT_CLA_ERROR_CODES.unavailable, {
        operation,
        service: SERVICE,
        clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable,
      });
    }
    return upstream;
  }

  private async findOwnedGitlabGroup(req: Request, projectSfid: string, groupId: number, operation: string): Promise<ProjectGitlabGroup> {
    const org = (await this.fetchGitlabOrganizations(req, projectSfid, operation)).find(
      (candidate) => candidate.project_sfid === projectSfid && candidate.organization_external_id === groupId
    );
    if (!org) {
      throw new ResourceNotFoundError('GitLab group in this project', String(groupId), { operation, service: SERVICE, code: PROJECT_CLA_ERROR_CODES.notFound });
    }
    return toProjectGitlabGroup(org, projectSfid, false);
  }

  private async writeGitlab(
    req: Request,
    operation: string,
    errorMessage: string,
    url: string,
    request: { method: 'PUT' | 'DELETE'; body?: unknown }
  ): Promise<void> {
    try {
      await gatewayFetch<unknown>(req, url, {
        operation,
        service: SERVICE,
        method: request.method,
        body: request.body,
        errorMessage,
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
        acceptEmptyBody: true,
      });
    } catch (error: unknown) {
      throw toGitlabGroupError(error, operation);
    }
  }

  private gerritsUrl(projectSfid: string, claGroupId: string): string {
    return `${claServiceBaseUrl(SERVICE)}/v4/cla-group/${encodeURIComponent(claGroupId)}/project/${encodeURIComponent(projectSfid)}/gerrits`;
  }

  private async fetchGitlabOrganizations(req: Request, projectSfid: string, operation: string): Promise<EasyClaProjectGitlabOrganization[]> {
    let upstream: unknown;
    try {
      upstream = await gatewayFetch<unknown>(req, this.gitlabOrganizationsUrl(projectSfid), {
        operation,
        service: SERVICE,
        errorMessage: 'Failed to fetch project GitLab groups',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
        bearerToken: isImpersonating(req) ? req.bearerToken : undefined,
        bypassCache: true,
      });
    } catch (error: unknown) {
      throw toGitlabGroupError(error, operation);
    }
    return this.gitlabListFrom(upstream, operation);
  }

  private gitlabListFrom(upstream: unknown, operation: string): EasyClaProjectGitlabOrganization[] {
    if (!isWellFormedGitlabOrganizationList(upstream)) {
      throw new MicroserviceError('Failed to read project GitLab groups: malformed response from upstream', 502, PROJECT_CLA_ERROR_CODES.unavailable, {
        operation,
        service: SERVICE,
        clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable,
      });
    }
    return (upstream?.list ?? []).filter((org) => !!org.organization_full_path);
  }

  private gitlabProjectUrl(projectSfid: string): string {
    return `${claServiceBaseUrl(SERVICE)}/v4/project/${encodeURIComponent(projectSfid)}/gitlab`;
  }

  private gitlabOrganizationsUrl(projectSfid: string): string {
    return `${this.gitlabProjectUrl(projectSfid)}/organizations`;
  }

  private async findGithubOrganization(req: Request, projectSfid: string, organizationName: string, operation: string): Promise<ProjectGithubOrganization> {
    const lower = organizationName.toLowerCase();
    const organization = (await this.listGithubOrganizations(req, projectSfid)).find((candidate) => candidate.organizationName.toLowerCase() === lower);
    if (!organization) {
      throw new ResourceNotFoundError('GitHub organization in this project', organizationName, {
        operation,
        service: SERVICE,
        code: PROJECT_CLA_ERROR_CODES.notFound,
      });
    }
    return organization;
  }

  private async writeGithub(
    req: Request,
    operation: string,
    errorMessage: string,
    url: string,
    request: { method: 'POST' | 'PUT' | 'DELETE'; body?: unknown }
  ): Promise<void> {
    try {
      await gatewayFetch<unknown>(req, url, {
        operation,
        service: SERVICE,
        method: request.method,
        body: request.body,
        errorMessage,
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
        acceptEmptyBody: true,
      });
    } catch (error: unknown) {
      throw toProjectClaError(error, operation);
    }
  }

  private githubProjectUrl(projectSfid: string): string {
    return `${claServiceBaseUrl(SERVICE)}/v4/project/${encodeURIComponent(projectSfid)}/github`;
  }

  private githubOrganizationsUrl(projectSfid: string): string {
    return `${this.githubProjectUrl(projectSfid)}/organizations`;
  }

  private async getSignedDocument(
    req: Request,
    claGroupId: string,
    signatureId: string,
    operation: string,
    resource: string,
    isExpectedType: (record: EasyClaSignatureRecord) => boolean
  ): Promise<ProjectClaDownloadLink> {
    await this.requireLfStaff(req, operation);
    const signature = await this.fetchDownload<EasyClaSignatureRecord>(
      req,
      operation,
      `${claServiceBaseUrl(SERVICE)}/v4/signatures/id/${encodeURIComponent(signatureId)}`
    );
    if (!signature || !isSameClaGroup(signature.projectID, claGroupId) || !isExpectedType(signature)) {
      throw new ResourceNotFoundError(resource, signatureId, { operation, service: SERVICE, code: PROJECT_CLA_ERROR_CODES.notFound });
    }
    const upstream = await this.fetchDownload<EasyClaSignedDocument>(
      req,
      operation,
      `${claServiceBaseUrl(SERVICE)}/v4/signatures/${encodeURIComponent(signatureId)}/signed-document`
    );
    return httpsDownloadUrl(upstream?.signed_cla_url, operation);
  }

  private async fetchCsv(req: Request, operation: string, errorMessage: string, url: string): Promise<Buffer> {
    try {
      return await gatewayFetchBinary(req, url, {
        operation,
        service: SERVICE,
        errorMessage,
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
        bearerToken: isImpersonating(req) ? req.bearerToken : undefined,
        bypassCache: true,
      });
    } catch (error: unknown) {
      throw toProjectClaError(error, operation);
    }
  }

  private async fetchDownload<T>(req: Request, operation: string, url: string): Promise<T | null> {
    try {
      return await gatewayFetch<T>(req, url, {
        operation,
        service: SERVICE,
        errorMessage: 'Failed to fetch the signed CLA download',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
        bearerToken: isImpersonating(req) ? req.bearerToken : undefined,
        bypassCache: true,
      });
    } catch (error: unknown) {
      throw toProjectClaError(error, operation);
    }
  }

  private claGroupUrl(claGroupId: string): string {
    return `${claServiceBaseUrl(SERVICE)}/v4/cla-group/${encodeURIComponent(claGroupId)}`;
  }

  private signaturesProjectUrl(claGroupId: string): string {
    return `${claServiceBaseUrl(SERVICE)}/v4/signatures/project/${encodeURIComponent(claGroupId)}`;
  }

  private async getTemplateName(req: Request, templateId: string): Promise<string> {
    if (!templateId) return '';
    const operation = 'get_project_cla_template_name';
    try {
      const templates = await gatewayFetch<unknown>(req, `${claServiceBaseUrl(SERVICE)}/v4/template`, {
        operation,
        service: SERVICE,
        errorMessage: 'Failed to fetch CLA templates',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
        bearerToken: isImpersonating(req) ? req.bearerToken : undefined,
      });
      const match = Array.isArray(templates)
        ? templates.find((template): template is EasyClaTemplate => isRecord(template) && template['ID'] === templateId)
        : undefined;
      return typeof match?.Name === 'string' ? match.Name : '';
    } catch (error: unknown) {
      logger.warning(req, operation, 'CLA template name lookup failed', { template_id: templateId, reason: (error as Error)?.message ?? 'unknown' });
      return '';
    }
  }

  /** The table of enrolled projects as an optional extra: a read that fails is logged and answers nothing filed. */
  private async listClaGroupsFiledUnderOrNone(req: Request, projectSfid: string, fresh: boolean, operation: string): Promise<EasyClaGroupProjects[]> {
    try {
      return await this.listClaGroupsFiledUnder(req, projectSfid, fresh);
    } catch (error) {
      logger.warning(req, operation, 'Enrolled projects read failed; using the CLA Group list as it came', { reason: (error as Error)?.message ?? 'unknown' });
      return [];
    }
  }

  /**
   * EasyCLA has no read of one CLA Group by its id, so the CLA Group is taken from the list of a project enrolled in it.
   * The next project is tried when one cannot be read or its list lacks the CLA Group, until `deadline`. One warning is logged for a CLA Group
   * that stays unread.
   */
  private async findClaGroupThroughItsProjects(
    req: Request,
    group: EasyClaGroupProjects,
    fresh: boolean,
    operation: string,
    deadline: number
  ): Promise<EasyClaGroupSummary | null> {
    const projectSfids = [...new Set(group.project_sfid_list ?? [])]
      .filter((sfid) => SALESFORCE_ID_PATTERN.test(sfid))
      .slice(0, LEFT_OUT_CLA_GROUP_PROJECT_TRIES);
    let reason = 'no usable project id';
    for (const projectSfid of projectSfids) {
      try {
        const summaries = Date.now() < deadline ? await byDeadline(this.listClaGroupSummaries(req, projectSfid, fresh), deadline) : null;
        if (summaries === null) {
          reason = 'time limit reached';
          break;
        }
        const found = summaries.find((candidate) => isSameClaGroup(candidate.cla_group_id, group.cla_group_id));
        if (found) return found;
        reason = 'not in the list of its project';
      } catch (error) {
        reason = (error as Error)?.message ?? 'unknown';
      }
    }
    logger.warning(req, operation, 'A CLA Group the list leaves out could not be read', {
      cla_group_id: group.cla_group_id,
      projects_tried: projectSfids.length,
      reason,
    });
    return null;
  }
}
