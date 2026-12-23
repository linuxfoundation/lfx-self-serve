// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MONITOR_DEFAULT_ACCOUNT_OPTION, MONITOR_NO_ENABLED_CAMPAIGNS_NOTE } from '../constants/campaign.constants';
import {
  CampaignServiceAccountMonitorCampaign,
  CampaignServiceMonitorScope,
  MonitorAccountPickerOption,
  MonitorSystemAccountRead,
} from '../interfaces/campaign.interface';

/**
 * Which scope to ask for (#6209): `account` only while `LFX_CUTOVER_CAMPAIGN_SERVICE_MONITOR_ACCOUNT_SCOPE` is on and
 * the request opted in (`accountWide=true`, sent by the Monitor and Optimize tabs). Every campaign manager of the
 * project may read it (#7076; decided by the paid-marketing owners on 10–11 Dec, campaign-service#749 admits it on
 * `campaign_manager`), so no further role is checked. Anything else keeps the project-scoped read.
 */
export function campaignMonitorScope(flagOn: boolean, requested: boolean): CampaignServiceMonitorScope {
  return flagOn && requested ? 'account' : undefined;
}

/**
 * An ad-account picker's entries (#7076): the project's own connection's account first, then every account listed for
 * the platform, each once, by id. Blank ids are dropped, and a blank label shows the id. `withDefault` puts the
 * "Default account" entry first (no `accountKey`; the server picks), for a panel that has no account of its own.
 */
export function monitorAccountPickerOptions(
  own: MonitorAccountPickerOption | null,
  listed: readonly MonitorAccountPickerOption[] | null | undefined,
  withDefault = false
): MonitorAccountPickerOption[] {
  const options: MonitorAccountPickerOption[] = withDefault ? [MONITOR_DEFAULT_ACCOUNT_OPTION] : [];
  const seen = new Set<string>();
  for (const account of [...(own ? [own] : []), ...(listed ?? [])]) {
    const key = account.key.trim();
    if (key === '' || seen.has(key)) {
      continue;
    }
    seen.add(key);
    options.push({ key, label: account.label.trim() || key });
  }
  return options;
}

/** The picker's selection after its entries change: the current one while it is still offered, else the first entry. */
export function monitorAccountPickerSelection(options: readonly MonitorAccountPickerOption[], current: string): string {
  return options.some((option) => option.key === current) ? current : (options[0]?.key ?? '');
}

/**
 * The project an Optimize action item's campaigns are managed under when that is NOT the selected project, else `null`
 * (#7076). Action items name their campaigns only (Google's name several, the others one), so the item is joined to
 * the read's rows by name: it is withheld only when every row of those names is managed under the same other project
 * (`campaignMonitorManagedElsewhere`). A name no row carries, a row created outside LFX or by this project, or rows
 * that disagree keep the item, so the adopt flow stays offered for campaigns created outside LFX.
 */
export function campaignMonitorActionItemManagedElsewhere(
  campaignNames: readonly string[],
  campaigns: readonly { name: string; recordedProjectId?: string | null }[],
  selectedProject: string
): string | null {
  const owners = new Set(
    campaigns.filter((c) => campaignNames.includes(c.name)).map((c) => campaignMonitorManagedElsewhere(c.recordedProjectId, selectedProject))
  );
  if (owners.size !== 1) {
    return null;
  }
  const [owner] = owners;
  return owner ?? null;
}

/**
 * Stamps each mapped row of an account-wide read with the project campaign-service records it for,
 * joined on the platform campaign id: the project id, or `null` when no project records it (it was
 * created outside LFX). A project-scoped read is never passed here, so its rows keep the field absent.
 */
export function withRecordedProjects<R extends { campaignId: string; recordedProjectId?: string | null }, T extends { campaigns: R[] }>(
  response: T,
  payload: { campaigns?: Pick<CampaignServiceAccountMonitorCampaign, 'platform_campaign_id' | 'recorded_project_id'>[] }
): T {
  const owners = new Map((payload.campaigns ?? []).map((row) => [row.platform_campaign_id, row.recorded_project_id]));
  return {
    ...response,
    campaigns: response.campaigns.map((campaign) => {
      const owner = owners.get(campaign.campaignId);
      return { ...campaign, recordedProjectId: typeof owner === 'string' && owner.trim() !== '' ? owner : null };
    }),
  };
}

/**
 * The project an account-wide row is managed under when that is NOT the selected project, else `null` (#6209).
 * Such a row's levers (pause/resume, budget, bid) resolve the campaign within the SELECTED project and would offer to
 * adopt a campaign LFX already manages, so the tab withholds them and says where it is managed. A row created outside
 * LFX (`null`) keeps them, adoption included, and a project-scoped row (`undefined`) is unchanged.
 */
export function campaignMonitorManagedElsewhere(recordedProjectId: string | null | undefined, selectedProject: string): string | null {
  return typeof recordedProjectId === 'string' && recordedProjectId !== selectedProject ? recordedProjectId : null;
}

/**
 * The Monitor row's provenance tag: `null` on a project-scoped row (no tag), "Created outside LFX"
 * when no project records it, otherwise the project it was created or adopted under.
 */
export function campaignMonitorProvenance(recordedProjectId: string | null | undefined): string | null {
  if (recordedProjectId === undefined) {
    return null;
  }
  return recordedProjectId === null ? 'Created outside LFX' : `LFX: ${recordedProjectId}`;
}

/**
 * True when a Google Monitor read covered the project's OWN connected Google Ads account (#7380): adoption reads
 * the campaign under that account only, so a campaign on any other account, or on a read that names either
 * account not at all, cannot be adopted from its row. Customer ids compare by digits, so `123-456-7890` and
 * `1234567890` are the same account.
 */
export function googleMonitorReadsOwnConnection(readAccountId: string | null | undefined, ownConnectionAccountId: string | null | undefined): boolean {
  const digits = (id: string | null | undefined): string => (id ?? '').replace(/\D/g, '');
  const read = digits(readAccountId);
  return read !== '' && read === digits(ownConnectionAccountId);
}

/**
 * A system-account read (#5889) that was account-wide: its empty state and note must stop saying only the project's
 * campaigns are shown. A response with no `systemAccountRead` is returned as is.
 */
export function withAccountWideSystemAccountRead<T extends { systemAccountRead?: MonitorSystemAccountRead }>(response: T): T {
  if (!response.systemAccountRead) {
    return response;
  }
  return { ...response, systemAccountRead: { ...response.systemAccountRead, accountWide: true, emptyMessage: 'No active campaigns found on this account.' } };
}

/**
 * The note under a panel read through the LF system account (#5889): which ad account was read and which campaigns
 * are shown. `null` when the read named no account (nothing recorded yet) or did not go through the system account.
 */
export function campaignMonitorSystemAccountNote(label: string, read: MonitorSystemAccountRead | undefined): string | null {
  if (!read?.accountId) {
    return null;
  }
  const shown = read.accountWide
    ? 'Every campaign on the account is shown, tagged with the project that created it or as created outside LFX.'
    : `This project has no ${label} account bound of its own, so only the campaigns created for it are shown.`;
  return `Read from ${label} account ${read.accountId} through the LF system account. ${shown}`;
}

/**
 * The note under the Google Ads panel when campaign-service, not the project's own connection, decided which
 * account was read: the customer the project's campaigns were created under (#5622), or the LF shared account
 * an account-wide read named (#6209). `null` for the project's own connection or a read that named none.
 */
export function campaignMonitorGoogleAccountNote(
  origin: 'connection' | 'recorded_campaigns' | 'shared_account' | undefined,
  accountId: string | undefined,
  accountWide = false
): string | null {
  if (!accountId) {
    return null;
  }
  if (origin === 'recorded_campaigns') {
    const shown = accountWide ? ', shown account-wide' : '';
    return `Read from Google Ads account ${accountId}, the account this project's campaigns were created under${shown}. This project has no Google Ads account bound of its own.`;
  }
  if (origin === 'shared_account') {
    return `Read from Google Ads account ${accountId}, the LF shared account, shown account-wide. This project has no Google Ads account bound of its own.`;
  }
  return null;
}

/**
 * True when a Monitor panel's account totals show delivery in the window: spend, impressions or clicks above 0 (#7189).
 * Missing totals (a read that failed or has not loaded) show none.
 */
export function hasAccountDelivery(totals: { spend: number; impressions: number; clicks: number } | null | undefined): boolean {
  return !!totals && (totals.spend > 0 || totals.impressions > 0 || totals.clicks > 0);
}

/**
 * The note a Monitor panel shows under its KPI strip, in place of the campaign table, when it lists no campaign but its
 * totals show delivery (#7189): an account-wide read lists only enabled campaigns, while its totals cover every
 * campaign that ran in the window. `null` when the panel lists campaigns, or when the account delivered nothing, which
 * keeps the panel's empty state.
 */
export function campaignMonitorEmptyListNote(
  campaignCount: number,
  totals: { spend: number; impressions: number; clicks: number } | null | undefined
): string | null {
  return campaignCount === 0 && hasAccountDelivery(totals) ? MONITOR_NO_ENABLED_CAMPAIGNS_NOTE : null;
}
