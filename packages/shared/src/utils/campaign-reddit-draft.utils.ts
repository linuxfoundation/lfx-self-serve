// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  DEFAULT_REDDIT_BUDGET_USD,
  DEFAULT_REDDIT_CONVERSION_EVENT,
  DEFAULT_REDDIT_CUSTOM_AUDIENCES,
  DEFAULT_REDDIT_DELIVERY,
  DEFAULT_REDDIT_OBJECTIVE,
  DEFAULT_REDDIT_POST_OPTIONS,
  DEFAULT_REDDIT_ADGROUP_BUDGETS,
  DEFAULT_REDDIT_TARGETING_EXCLUSIONS,
  REDDIT_SPEND_CAP_UNREADABLE,
} from '../constants/campaign.constants';
import type {
  CampaignBriefOutput,
  RedditAdVariant,
  RedditBriefReset,
  RedditBriefSeed,
  RedditDraftRestore,
  RedditDraftSnapshot,
  RedditDraftState,
} from '../interfaces/campaign.interface';
import { redditAdVariantsFromDraft } from './campaign-reddit-ad-variants.utils';
import { emptyRedditBidStrategyDraft, redditBidStrategyFromDraft, redditBidStrategyHeld } from './campaign-reddit-bid-strategy.utils';
import { redditConversionEventFromDraft } from './campaign-reddit-conversion-event.utils';
import { redditCustomAudienceIdsFromDraft } from './campaign-reddit-custom-audiences.utils';
import { redditDeliveryDraftFields, redditDeliveryFromDraft } from './campaign-reddit-delivery.utils';
import { emptyRedditDemographicsDraft, redditDemographicsFromDraft, redditDemographicsHeld } from './campaign-reddit-demographics.utils';
import { redditGeoTargetsFromDraft } from './campaign-reddit-geo-targets.utils';
import { redditPostOptionsFromDraft, redditPostOptionsHeld } from './campaign-reddit-post-options.utils';
import { redditAdGroupBudgetsFromDraft, redditNegativeKeywordsFromDraft, redditSpendCapFromDraft } from './campaign-reddit-create-controls-draft.utils';
import { redditEventTrackersFromDraft } from './campaign-reddit-event-trackers.utils';
import { redditExcludedSubCountryGeoFromDraft } from './campaign-reddit-subcountry-exclusions.utils';
import { redditSubCountryGeoFromDraft } from './campaign-reddit-subcountry-geo.utils';
import { redditTargetingSearchNamesFromDraft, redditTargetingSearchNamesHeld } from './campaign-reddit-targeting-search.utils';
import { redditTargetingExclusionsFromDraft } from './campaign-reddit-targeting-exclusions.utils';
import { redditKeywordsFromDraft } from './campaign-reddit-keywords.utils';
import { redditBriefInterestSeed, redditTargetingListFromDraft } from './campaign-reddit-targeting-lists.utils';
import { emptyRedditVideoPostDraft, redditVideoPostFromDraft, redditVideoPostHeld } from './campaign-reddit-video.utils';
import { redditCarouselCardsFromDraft } from './campaign-reddit-carousel.utils';

/**
 * The Implement tab's Reddit draft rules (#5980): what the draft carries, what a restore sets, what a brief switch resets
 * and what a brief seeds. The component reads its signals and the pixel form, and runs the writes and upload steps these return.
 */

/**
 * The Reddit draft fields: every typed value as held, whatever the capabilities say (a capability decides what is sent,
 * not what the draft remembers), and the upload slot. A failure is carried only with the brief it failed for, so it
 * stays, and keeps holding Create, across a tab switch.
 */
export function redditDraftFields(state: RedditDraftState): RedditDraftSnapshot {
  // The picked names (D24) only for the locations and interests still held, and only once there is one.
  const searchNames = redditTargetingSearchNamesHeld(state.targetingSearchNames, [
    ...state.subCountryGeoTargets,
    ...(state.editedTargetingLists?.interests ?? []),
  ]);
  return {
    redditBudgetUsd: state.budgetUsd,
    redditObjective: state.objective,
    redditPostUrl: state.postUrl,
    redditImageUrl: state.imageUrl,
    redditCallToAction: state.callToAction,
    redditConversionPixelId: state.conversionPixelId,
    redditImageAssetId: state.assetId,
    redditImageAssetName: state.assetName,
    redditImageAssetBriefId: state.assetBriefId,
    redditImageUploadPendingName: state.uploadPendingName,
    redditImageUploadPendingBriefId: state.uploadPendingBriefId,
    redditImageUploadFailedMessage: state.uploadFailedBriefId ? state.uploadError : '',
    redditImageUploadFailedBriefId: state.uploadFailedBriefId,
    redditVideoGoal: state.videoGoal,
    // Only once the video or its thumbnail is picked (#6108 row 8), so a draft that never used them is unchanged.
    ...(redditVideoPostHeld(state.videoPost) ? { redditVideoPost: { ...state.videoPost } } : {}),
    // Only once a carousel is started (#7481), so a draft that never used one is unchanged.
    ...(state.carouselCards && state.carouselCards.length > 0 ? { redditCarouselCards: state.carouselCards.map((card) => ({ ...card })) } : {}),
    redditConversionEvent: state.conversionEvent,
    redditCustomAudienceIds: [...state.customAudiences.customAudienceIds],
    redditExcludedCustomAudienceIds: [...state.customAudiences.excludedCustomAudienceIds],
    redditExcludedSubreddits: [...state.targetingExclusions.excludedSubreddits],
    redditExcludedGeoTargets: [...state.targetingExclusions.excludedGeoTargets],
    // Only once a location is added (#6108 row 7), so a draft that never used them is unchanged.
    ...(state.subCountryGeoTargets.length > 0 ? { redditSubCountryGeoTargets: [...state.subCountryGeoTargets] } : {}),
    ...(state.excludedSubCountryGeoTargets.length > 0 ? { redditExcludedSubCountryGeoTargets: [...state.excludedSubCountryGeoTargets] } : {}),
    ...(Object.keys(searchNames).length > 0 ? { redditTargetingSearchNames: searchNames } : {}),
    // Only once a target cost or cost cap is chosen (D11), so a draft that never used one is unchanged.
    ...(redditBidStrategyHeld(state.bidStrategy) ? { redditBidStrategy: { ...state.bidStrategy } } : {}),
    // Only once a gender, language or window is set (#6108 row 9), so a draft that never used them is unchanged.
    ...(redditDemographicsHeld(state.demographics)
      ? {
          redditDemographics: {
            gender: state.demographics.gender,
            languages: [...state.demographics.languages],
            schedule: state.demographics.schedule.map((window) => ({ ...window })),
          },
        }
      : {}),
    ...(state.editedTargetingLists
      ? {
          redditEditedSubreddits: [...state.editedTargetingLists.subreddits],
          redditEditedInterests: [...state.editedTargetingLists.interests],
        }
      : {}),
    ...(state.editedKeywords ? { redditEditedKeywords: [...state.editedKeywords] } : {}),
    ...(state.editedGeoTargets ? { redditEditedGeoTargets: [...state.editedGeoTargets] } : {}),
    ...redditDeliveryDraftFields(state.delivery),
    // Only once one differs from its default (#7477), so a draft that never used them is unchanged.
    ...(redditPostOptionsHeld(state.postOptions) ? { redditPostOptions: { ...state.postOptions } } : {}),
    ...(state.eventTrackers.length > 0 ? { redditEventTrackers: state.eventTrackers.map((tracker) => ({ ...tracker })) } : {}),
    // Only once used (cs#901, cs#902), so a draft that never used them is unchanged.
    ...(state.negativeKeywords.length > 0 ? { redditNegativeKeywords: [...state.negativeKeywords] } : {}),
    ...(state.adGroupBudgets.enabled ? { redditAdGroupBudgets: { ...state.adGroupBudgets } } : {}),
    // A box holding text that is not a number is kept as held, never as no cap: only clearing the box removes the cap.
    ...(state.spendCapUsd === null ? {} : { redditSpendCapUsd: Number.isFinite(state.spendCapUsd) ? state.spendCapUsd : REDDIT_SPEND_CAP_UNREADABLE }),
    ...(state.editedVariants ? { redditEditedVariants: state.editedVariants.map((variant) => ({ ...variant })) } : {}),
  };
}

/**
 * What restoring `draft` does to the Reddit section. Present-only (`!== undefined`): a field an older draft omits leaves
 * the brief's seed or the default standing, while an empty string is a deliberate clear and is restored. An objective the
 * picker no longer offers is restored too, so it stays visible and on the wire. The pixel only when it is a string. The
 * uploaded image whole, keyed on its id. A failed upload only with the brief it failed for; a running one is resumed.
 * The conversion event only when it is one Reddit takes; any other leaves the default standing. The custom audience lists
 * when either is an array, keeping only its strings (a list the create would refuse stays visible, and holds Create); the
 * targeting exclusion lists the same way. The edited subreddits and interests (#6108 row 4) when either is an array, to
 * set over the brief's seed; the draft carries them only once edited. The delivery choices (#6108 row 5) when any of
 * their four keys is present, each unreadable one at its default (`redditDeliveryFromDraft`). The edited ad variants
 * (#6108 row 6) when they are an array, to set over the brief's seed (`redditAdVariantsFromDraft`).
 */
export function redditDraftRestore(draft: RedditDraftSnapshot): RedditDraftRestore {
  const restore: RedditDraftRestore = {};
  if (draft.redditBudgetUsd !== undefined) restore.budgetUsd = draft.redditBudgetUsd;
  if (draft.redditObjective !== undefined) restore.objective = draft.redditObjective;
  if (draft.redditPostUrl !== undefined) restore.postUrl = draft.redditPostUrl;
  if (draft.redditImageUrl !== undefined) restore.imageUrl = draft.redditImageUrl;
  if (draft.redditCallToAction !== undefined) restore.callToAction = draft.redditCallToAction;
  if (typeof draft.redditConversionPixelId === 'string') restore.conversionPixelId = draft.redditConversionPixelId;
  if (draft.redditImageAssetId !== undefined) {
    restore.asset = { id: draft.redditImageAssetId, name: draft.redditImageAssetName ?? '', briefId: draft.redditImageAssetBriefId ?? '' };
  }
  if (draft.redditImageUploadFailedMessage && draft.redditImageUploadFailedBriefId) {
    restore.failedUpload = { message: draft.redditImageUploadFailedMessage, briefId: draft.redditImageUploadFailedBriefId };
  }
  if (draft.redditImageUploadPendingName) {
    restore.pendingUpload = { name: draft.redditImageUploadPendingName, briefId: draft.redditImageUploadPendingBriefId ?? '' };
  }
  if (draft.redditVideoGoal !== undefined) restore.videoGoal = draft.redditVideoGoal;
  // The stored video post (#6108 row 8) when it is an object, each field that is not text read as blank.
  const videoPost = redditVideoPostFromDraft(draft.redditVideoPost);
  if (videoPost !== undefined) restore.videoPost = videoPost;
  // The carousel's cards (#7481) when they are a list, each field that is not text read as blank.
  const carouselCards = redditCarouselCardsFromDraft(draft.redditCarouselCards);
  if (carouselCards !== undefined) restore.carouselCards = carouselCards;
  const conversionEvent = redditConversionEventFromDraft(draft.redditConversionEvent);
  if (conversionEvent !== undefined) restore.conversionEvent = conversionEvent;
  const customAudienceIds = redditCustomAudienceIdsFromDraft(draft.redditCustomAudienceIds);
  const excludedCustomAudienceIds = redditCustomAudienceIdsFromDraft(draft.redditExcludedCustomAudienceIds);
  if (customAudienceIds !== undefined || excludedCustomAudienceIds !== undefined) {
    restore.customAudiences = { customAudienceIds: customAudienceIds ?? [], excludedCustomAudienceIds: excludedCustomAudienceIds ?? [] };
  }
  const excludedSubreddits = redditTargetingExclusionsFromDraft(draft.redditExcludedSubreddits);
  const excludedGeoTargets = redditTargetingExclusionsFromDraft(draft.redditExcludedGeoTargets);
  if (excludedSubreddits !== undefined || excludedGeoTargets !== undefined) {
    restore.targetingExclusions = { excludedSubreddits: excludedSubreddits ?? [], excludedGeoTargets: excludedGeoTargets ?? [] };
  }
  // The regions, cities and DMAs (#6108 row 7) when they are an array, keeping only its strings.
  const subCountryGeoTargets = redditSubCountryGeoFromDraft(draft.redditSubCountryGeoTargets);
  if (subCountryGeoTargets !== undefined) restore.subCountryGeoTargets = subCountryGeoTargets;
  const excludedSubCountryGeoTargets = redditExcludedSubCountryGeoFromDraft(draft.redditExcludedSubCountryGeoTargets);
  if (excludedSubCountryGeoTargets !== undefined) restore.excludedSubCountryGeoTargets = excludedSubCountryGeoTargets;
  // The picked locations' and interests' names (D24) when they are an object.
  const targetingSearchNames = redditTargetingSearchNamesFromDraft(draft.redditTargetingSearchNames);
  if (targetingSearchNames !== undefined) restore.targetingSearchNames = targetingSearchNames;
  // The target cost or cost cap (D11) when it is an object, an unknown strategy or amount read as unset.
  const bidStrategy = redditBidStrategyFromDraft(draft.redditBidStrategy);
  if (bidStrategy !== undefined) restore.bidStrategy = bidStrategy;
  // The gender, languages and schedule (#6108 row 9) when they are an object, each unreadable value at its default.
  const demographics = redditDemographicsFromDraft(draft.redditDemographics);
  if (demographics !== undefined) restore.demographics = demographics;
  const subreddits = redditTargetingListFromDraft(draft.redditEditedSubreddits);
  const interests = redditTargetingListFromDraft(draft.redditEditedInterests);
  if (subreddits !== undefined || interests !== undefined) {
    restore.editedTargetingLists = { subreddits: subreddits ?? [], interests: interests ?? [] };
  }
  const editedKeywords = redditKeywordsFromDraft(draft.redditEditedKeywords);
  if (editedKeywords !== undefined) restore.editedKeywords = editedKeywords;
  const editedGeoTargets = redditGeoTargetsFromDraft(draft.redditEditedGeoTargets);
  if (editedGeoTargets !== undefined) restore.editedGeoTargets = editedGeoTargets;
  const delivery = redditDeliveryFromDraft(draft);
  if (delivery !== undefined) restore.delivery = delivery;
  // The comments, display URL, attribution window (#7477) and traffic goal (#7560) when they are an object, each unreadable value at its default.
  const postOptions = redditPostOptionsFromDraft(draft.redditPostOptions);
  if (postOptions !== undefined) restore.postOptions = postOptions;
  const eventTrackers = redditEventTrackersFromDraft(draft.redditEventTrackers);
  if (eventTrackers !== undefined) restore.eventTrackers = eventTrackers;
  const negativeKeywords = redditNegativeKeywordsFromDraft(draft.redditNegativeKeywords);
  if (negativeKeywords !== undefined) restore.negativeKeywords = negativeKeywords;
  const adGroupBudgets = redditAdGroupBudgetsFromDraft(draft.redditAdGroupBudgets);
  if (adGroupBudgets !== undefined) restore.adGroupBudgets = adGroupBudgets;
  const spendCapUsd = redditSpendCapFromDraft(draft.redditSpendCapUsd);
  if (spendCapUsd !== undefined) restore.spendCapUsd = spendCapUsd;
  const editedVariants = redditAdVariantsFromDraft(draft.redditEditedVariants);
  if (editedVariants !== undefined) restore.editedVariants = editedVariants;
  return restore;
}

/**
 * What a brief switch resets the Reddit section to (#4589, #4648): each value the brief does not derive back to its
 * default, and the lists seeded only from Reddit copy emptied, so a brief without any opens on none. The pixel form and
 * the uploaded image are not here: the form is reset in place, and the image is scoped to its brief. The video post's
 * picks (#6108 row 8) are cleared: they belong to the brief they were picked from, and a held one changes what is sent.
 * The gender, languages and schedule (#6108 row 9) go back to every gender, every language and any time, and the
 * target cost or cost cap (D11) to none.
 */
export function redditBriefReset(): RedditBriefReset {
  return {
    postUrl: '',
    imageUrl: '',
    callToAction: '',
    objective: DEFAULT_REDDIT_OBJECTIVE,
    videoGoal: '',
    videoPost: emptyRedditVideoPostDraft(),
    carouselCards: [],
    conversionEvent: DEFAULT_REDDIT_CONVERSION_EVENT,
    customAudiences: {
      customAudienceIds: [...DEFAULT_REDDIT_CUSTOM_AUDIENCES.customAudienceIds],
      excludedCustomAudienceIds: [...DEFAULT_REDDIT_CUSTOM_AUDIENCES.excludedCustomAudienceIds],
    },
    targetingExclusions: {
      excludedSubreddits: [...DEFAULT_REDDIT_TARGETING_EXCLUSIONS.excludedSubreddits],
      excludedGeoTargets: [...DEFAULT_REDDIT_TARGETING_EXCLUSIONS.excludedGeoTargets],
    },
    subCountryGeoTargets: [],
    excludedSubCountryGeoTargets: [],
    targetingSearchNames: {},
    demographics: emptyRedditDemographicsDraft(),
    bidStrategy: emptyRedditBidStrategyDraft(),
    delivery: {
      ...DEFAULT_REDDIT_DELIVERY,
      placements: [...DEFAULT_REDDIT_DELIVERY.placements],
      platforms: [...DEFAULT_REDDIT_DELIVERY.platforms],
    },
    postOptions: { ...DEFAULT_REDDIT_POST_OPTIONS },
    eventTrackers: [],
    negativeKeywords: [],
    adGroupBudgets: { ...DEFAULT_REDDIT_ADGROUP_BUDGETS },
    spendCapUsd: null,
    budgetUsd: DEFAULT_REDDIT_BUDGET_USD,
    variants: [],
    subreddits: [],
    interests: [],
    keywords: [],
    geoTargets: [],
  };
}

/**
 * What a brief's Reddit copy seeds, or `null` when it has none (the reset lists then stand). The typed `redditCopy` wins
 * over the legacy `structuredCopy.reddit_promoted` block, whose missing lists seed empty. Interests always seed empty
 * ({@link redditBriefInterestSeed}), whatever the brief names.
 */
export function redditBriefSeed(brief: Pick<CampaignBriefOutput, 'structuredCopy' | 'redditCopy'>): RedditBriefSeed | null {
  if (brief.redditCopy) {
    return {
      variants: brief.redditCopy.variants,
      subreddits: brief.redditCopy.recommendedSubreddits,
      interests: redditBriefInterestSeed(),
      keywords: brief.redditCopy.recommendedKeywords,
      geoTargets: brief.redditCopy.recommendedGeos,
    };
  }
  const legacy = brief.structuredCopy?.['reddit_promoted'] as Record<string, unknown> | undefined;
  if (!legacy) return null;
  return {
    variants: (legacy['variants'] as RedditAdVariant[]) ?? [],
    subreddits: (legacy['recommended_subreddits'] as string[]) ?? [],
    interests: redditBriefInterestSeed(),
    keywords: (legacy['recommended_keywords'] as string[]) ?? [],
    geoTargets: (legacy['recommended_geos'] as string[]) ?? [],
  };
}
