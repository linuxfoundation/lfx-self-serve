// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MetaAdAddContent } from './campaign-meta-ad-add.interface';

/** What the new ad shows: nothing of its own, an image stored for the brief, or a video stored for the brief. */
export type MetaAdAddMedia = 'none' | 'image' | 'video';

/** The **Add ad** form's values (#7960), as typed. `''` in an id means nothing chosen. */
export interface MetaAdAddDraft {
  primaryText: string;
  headline: string;
  description: string;
  media: MetaAdAddMedia;
  imageAssetId: string;
  videoAssetId: string;
  activate: boolean;
  /** The ad to pause once the new one is on; kept while `activate` is off, but not sent. */
  replacesAdId: string;
}

/** The form's fields that can hold a refusal. */
export type MetaAdAddField = 'primaryText' | 'headline' | 'description' | 'imageAssetId' | 'videoAssetId';

/** Why each field cannot be sent; empty when the form can be. */
export type MetaAdAddFieldErrors = Partial<Record<MetaAdAddField, string>>;

/** A choice in one of the form's lists. */
export interface MetaAdAddOption {
  label: string;
  value: string;
}

/**
 * How an add ended when it did not simply succeed. `incomplete`: the ad exists, a later step failed. `unconfirmed`: it may
 * exist. Neither may be repeated without looking. `conflict` and `failed`: no ad was added.
 */
export interface MetaAdAddFailure {
  state: 'incomplete' | 'unconfirmed' | 'conflict' | 'failed';
  message: string;
}

/** What the Meta ad sets panel may offer for new ads (#7961): **Add ad** at all, and a video in it. */
export interface MetaAdAddAccess {
  enabled: boolean;
  video: boolean;
}

/** The new ad the Meta ad sets panel asks its parent to send. */
export interface MetaAdAddPanelRequest {
  adSetId: string;
  adSetName: string;
  ad: MetaAdAddContent;
}

/** What a 2xx answer to an add proves. `added`: everything asked for was done. The others read as in `MetaAdAddFailure`. */
export interface MetaAdAddAnswer {
  state: 'added' | 'incomplete' | 'unconfirmed';
  message: string;
}
