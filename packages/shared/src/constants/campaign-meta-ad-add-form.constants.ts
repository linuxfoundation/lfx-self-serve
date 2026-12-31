// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MetaAdAddAccess, MetaAdAddDraft } from '../interfaces/campaign-meta-ad-add-form.interface';

/** An empty **Add ad** form (#7960): text only, and the ad left paused. */
export const EMPTY_META_AD_ADD_DRAFT: Readonly<MetaAdAddDraft> = {
  primaryText: '',
  headline: '',
  description: '',
  media: 'none',
  imageAssetId: '',
  videoAssetId: '',
  activate: false,
  replacesAdId: '',
};

/** What the form says the new ad takes from the campaign. */
export const META_AD_ADD_NOTE = "The new ad uses this campaign's Page, button and landing page, like its other ads.";

/** What the form says about an ad left paused: campaign-service does not record it as a deliberate pause. */
export const META_AD_ADD_PAUSED_NOTE = 'Left off, the ad is added paused. Resuming the campaign later turns it on with the other ads.';

/** What the panel says when an add was refused because the campaign changed since it was loaded. */
export const META_AD_ADD_CONFLICT_MESSAGE = 'This campaign changed since it was loaded, and no ad was added. Refresh the campaign list before trying again.';

/** What the panel says for a refusal that carried no readable message. */
export const META_AD_ADD_FAILURE_FALLBACK = 'The ad could not be added.';

/** No **Add ad** offered: the default, so a caller that forgets the access offers nothing (#7961). */
export const NO_META_AD_ADD_ACCESS: Readonly<MetaAdAddAccess> = { enabled: false, video: false };

/** What the panel says while an add is out. */
export const META_AD_ADD_PENDING_NOTE = 'Adding the ad. This can take up to two minutes while its image or video is sent to Meta.';
