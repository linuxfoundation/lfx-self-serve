// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CAMPAIGN_OPTION_GROUP_DEFAULT, CAMPAIGN_OPTION_GROUP_PROBLEM, GOOGLE_OPTION_GROUPS } from '../constants/campaign-option-group.constants';
import type { CampaignOptionGroupView, CampaignOptionSetting, GoogleOptionGroup, GoogleOptionGroupId } from '../interfaces/campaign-option-group.interface';

/** What the group `id` shows while closed: only the settings the campaign on screen offers count. */
export function campaignOptionGroupView<Id extends string>(id: Id, settings: readonly CampaignOptionSetting<Id>[]): CampaignOptionGroupView {
  const offered = settings.filter((setting) => setting.group === id && setting.shown);
  return {
    shown: offered.length > 0,
    changed: [...new Set(offered.filter((setting) => setting.changed).map((setting) => setting.label))],
    problem: offered.some((setting) => setting.problem),
  };
}

/** Every Google group with its title, its hint and what it shows. */
export function googleOptionGroupViews(settings: readonly CampaignOptionSetting<GoogleOptionGroupId>[]): Record<GoogleOptionGroupId, GoogleOptionGroup> {
  return Object.fromEntries(GOOGLE_OPTION_GROUPS.map(({ id, title, hint }) => [id, { title, hint, ...campaignOptionGroupView(id, settings) }])) as Record<
    GoogleOptionGroupId,
    GoogleOptionGroup
  >;
}

/** The closed group's status line: a problem first, then what is set, by the user, the brief or a saved draft, so nothing the create sends is hidden. */
export function campaignOptionGroupStatus(view: CampaignOptionGroupView): string {
  const changed = view.changed.length > 0 ? `Set: ${view.changed.join(', ')}` : '';
  if (view.problem) return changed === '' ? CAMPAIGN_OPTION_GROUP_PROBLEM : `${CAMPAIGN_OPTION_GROUP_PROBLEM}. ${changed}`;
  return changed === '' ? CAMPAIGN_OPTION_GROUP_DEFAULT : changed;
}

/** Whether `value` holds the same entries as `defaults`, in any order. */
export function campaignOptionListIsDefault(value: readonly string[], defaults: readonly string[]): boolean {
  return value.length === defaults.length && defaults.every((entry) => value.includes(entry));
}
