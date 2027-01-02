// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** The collapsed groups that hold the optional Google settings on Implement (#8120). */
export type GoogleOptionGroupId = 'audience' | 'extras' | 'bidding' | 'tracking';

/** One optional setting, as its group counts it. */
export interface CampaignOptionSetting<Id extends string> {
  group: Id;
  /** What the group's summary calls it. */
  label: string;
  /** Whether the campaign on screen offers it. One it does not offer counts for nothing. */
  shown: boolean;
  /** Whether it differs from its default, whoever set it: the user, the brief or a saved draft. */
  changed: boolean;
  /** Whether it holds Create until it is fixed. */
  problem: boolean;
}

/** What one group shows while closed. */
export interface CampaignOptionGroupView {
  /** Whether any of its settings is offered. */
  shown: boolean;
  /** The changed settings' labels, in order, each once. */
  changed: string[];
  problem: boolean;
}

/** One Google group as the page renders it. */
export interface GoogleOptionGroup extends CampaignOptionGroupView {
  title: string;
  hint: string;
}
