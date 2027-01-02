// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Server-side feature flags.
 *
 * The existing `feature-flag.service.ts` is the OpenFeature **Web** SDK: it runs in the
 * browser and returns Angular `Signal<T>`, so it cannot gate an Express handler. This
 * helper covers the server side only, and deliberately stays small. It was added so the
 * campaign-service cutover could move one endpoint at a time and roll a bad one back by
 * changing an environment variable, without shipping code; it now also gates a feature that
 * is not part of that cutover (`WeeklyBriefSlack`), so read it as "server-side flags"
 * generally rather than as cutover machinery.
 *
 * Be precise about what that buys, because "env var" reads as "instant" and it is not. The
 * chart injects these as container environment variables, so changing one edits the Deployment
 * pod template and reaches a process only through a rolling restart. What is avoided is a code
 * change, a build and an image promotion — not a rollout. Plan for the rollout: with the
 * default three replicas and a RollingUpdate, flag-on and flag-off pods overlap for its
 * duration. Whether that overlap is harmless is a PER-FLAG question, not a property of this
 * helper — each flag's own doc below states its answer:
 *
 * - `CampaignServiceJobs` — NO LONGER harmless to flip in any order, and this PR is what changed
 *   that. Routing depends on the job id's shape (`isCampaignServiceJobId`) as well as the flag, so
 *   a `job_` id goes to the in-process map on every pod regardless — but the premise that "a UUID
 *   cannot exist until creation is cut over" expired the moment `CampaignServiceCreate` shipped.
 *   A pod with JOBS off skips the shape check entirely and sends a UUID poll to its in-process
 *   map, answering terminal `not_found` for a campaign that is running and SPENDING. JOBS must be
 *   fully rolled out before CREATE and must stay on until outstanding UUID jobs drain; see its
 *   own doc below for the enable and rollback orders.
 * - `CampaignServiceBriefs` — the "harmless while persistence is write-only" argument has also
 *   expired: the read path (`loadBrief`, the Planning restore offer) is live behind this same
 *   flag, deliberately, so read and write flip together. Its doc says why.
 * - `WeeklyBriefSlack` — gates access to a feature rather than routing between two
 *   implementations, so overlap means some pods refuse a request others serve.
 *
 * A flag whose two paths can BOTH claim the same request needs a no-overlap rollout, or a
 * runtime configuration source every replica observes at once.
 *
 * Env vars are read on EVERY call rather than captured at module load. This buys NOTHING
 * operationally and the reason is worth stating, because per-request reads look like they
 * should: a running process's environment cannot be changed from outside. `kubectl set env`
 * patches the Deployment template and replaces pods; it does not reach into a live container.
 * So a per-call read and a module-load read behave identically in the cluster. The reason to
 * read per call is testability — a value frozen at import time cannot be varied across cases
 * without module-registry surgery — plus keeping the door open for a future dynamic source
 * that mutates `process.env` in-process. The cost is a map lookup per request, which is
 * nothing next to the HTTP call it gates.
 */

/** Every server-side flag, and what turning it ON does. */
export enum ServerFeatureFlag {
  /**
   * Serve `GET /api/campaigns/jobs/:jobId` from lfx-v2-campaign-service instead of the
   * in-process job map in `campaign-proxy.service.ts`. OFF keeps the current behaviour
   * byte-for-byte.
   */
  CampaignServiceJobs = 'LFX_CUTOVER_CAMPAIGN_SERVICE_JOBS',

  /**
   * Persist the generated brief to lfx-v2-campaign-service when the user leaves the Planning
   * tab. OFF keeps the brief where it lives today — a signal in `CampaignsComponent`, lost on
   * reload — and `POST /api/campaigns/brief/persist` answers `{ enabled: false }` without
   * calling anything.
   *
   * Unlike `CampaignServiceJobs` this flag has no id-shape backstop, because there is nothing
   * to disambiguate on the WRITE: persistence is additive.
   *
   * The paragraph that used to sit here said "nothing reads a brief id yet — campaign creation is
   * still the legacy path". Both halves have since stopped being true, and the safety argument
   * that rested on them went with it. The read-back (`loadBrief`, the Planning restore offer)
   * lives behind THIS flag, deliberately: a pod that read while the write flag was off would
   * report an empty brief for one sitting in front of the user. Read and write flip together.
   *
   * `CampaignServiceCreate` then consumes the brief ID this flag produces, which is why it is
   * checked second and is a no-op without this one.
   */
  CampaignServiceBriefs = 'LFX_CUTOVER_CAMPAIGN_SERVICE_BRIEFS',

  /**
   * Route campaign CREATION to lfx-v2-campaign-service instead of the per-platform Express
   * services in `campaign-proxy.service.ts`. OFF keeps the legacy path byte-for-byte.
   *
   * Requires BOTH `CampaignServiceBriefs` AND `CampaignServiceJobs` to be on. `createCampaigns`
   * gates on all three together — with either prerequisite off it returns `enabled: false` and
   * every create silently stays on the legacy path.
   *
   * BRIEFS, because the create route is `/projects/{slug}/briefs/{brief_id}/campaigns` — there is
   * no create-without-a-brief path, so without it there is no brief id to create from.
   *
   * JOBS, because a campaign-service create returns a job the client must then POLL. Creating
   * through the new system while the poll route still assumes legacy `job_...` ids would strand
   * the job: it exists and is spending, and nothing can report on it. JOBS is not merely an
   * "id-shape backstop" here, which is what an earlier version of this doc called it — for CREATE
   * it is a hard prerequisite.
   *
   * That id-shape distinction is what makes an overlapping rollout safe FOR JOB POLLING, and only
   * for that: campaign-service mints UUID job ids and the legacy path mints `job_...`, so a poll
   * is answered by whichever system actually owns that job regardless of which pod serves it. A
   * CREATE-flag-on pod creating and a CREATE-flag-off pod polling still works.
   *
   * It says NOTHING about the rest of a campaign's life. The same overlap mints a UUID campaign
   * that a pod without `CampaignServiceStatusToggle` refuses to pause — see that flag's doc below.
   * Do not read this paragraph as "an overlapping CREATE rollout is safe"; it covers the poll and
   * nothing else.
   *
   * That safety holds only while JOBS is on everywhere, and it is an ORDERING requirement, not
   * just a set of prerequisites: a pod with JOBS off does not apply the id-shape check at all and
   * sends the poll to its in-process map, where a UUID job does not exist. Enable JOBS first and
   * leave it on; disable CREATE first on the way back, and keep JOBS on until every outstanding
   * UUID job has drained. Otherwise a job that is real and SPENDING becomes unreportable.
   *
   * What it does NOT survive is a create that lands flag-on while the ad-platform connection for
   * that project is unconfigured: campaign-service reads credentials from its own connection
   * tables, never from this application's GADS_ / LINKEDIN_ environment variables.
   *
   * There IS a system-account fallback, and it is narrower than it sounds. `credsSource.resolve`
   * (campaign-service `internal/dispatch/creds.go`) falls back to the reserved system scope
   * (`model.SystemProjectID`) when the project has **no connection of its own** — so a create can
   * dispatch on the LF-owned ad account rather than failing. Three qualifications that matter
   * before relying on it:
   *
   *   - ONLY a genuine absence falls back. Any other failure — an unusable row, a decrypt error —
   *     means the project HAS a connection needing attention, and running its campaign on the LF
   *     account would spend LF money on a request the project believed was its own.
   *   - It is an AD-ACCOUNT fallback. HubSpot is deliberately excluded, because falling back there
   *     would write one tenant's contacts into the LF's own portal.
   *   - Spend lands on the LF account. Fine for an LF-run campaign; not what a foundation
   *     expects for theirs.
   *
   * So per-project connections are still the thing to provision before turning this on — created
   * with `POST /projects/{slug}/connection-{provider}` — and the fallback is a safety net for the
   * LF's own campaigns, not a substitute for them.
   */
  CampaignServiceCreate = 'LFX_CUTOVER_CAMPAIGN_SERVICE_CREATE',

  /**
   * Gates whether a Demand Gen Google campaign may be requested at all.
   *
   * SEPARATE from `CampaignServiceCreate` because it asks a different question: not "should
   * creates go through campaign-service?" but "does the DEPLOYED campaign-service understand
   * `googleAdsConfig.channel`?" That field ships with LFXV2-3257, and the two can be out of
   * step — the cutover flag may be on against a service that predates it.
   *
   * The failure it prevents is silent and expensive. Go's JSON decoder ignores unknown keys,
   * so an older campaign-service DROPS `channel` and builds its default SEARCH campaign
   * instead: real budget, no keywords, and per its own `googleAdsConfig.Keywords` doc it "can
   * never serve". Nothing reports an error — the job succeeds, and the wrong campaign is
   * discovered later in Google Ads.
   *
   * A capability flag rather than a version probe: campaign-service exposes no version
   * endpoint, and inferring support from a successful create is exactly the ambiguity that
   * makes the silent-Search case dangerous. OFF by default, so a deployment that has not
   * confirmed the upstream version refuses rather than guesses.
   */
  CampaignServiceDemandGen = 'LFX_CUTOVER_CAMPAIGN_SERVICE_DEMAND_GEN',

  /**
   * Gates whether a Performance Max, Video or Display Google campaign may be OFFERED at all.
   *
   * Offering is not unlocking. On, this permits a Performance Max or Display create and lets the
   * Video box render disabled-with-a-reason instead of vanishing; no value of it permits a Video
   * CREATE, which `GOOGLE_VIDEO_CREATE_SUPPORTED` refuses unconditionally one layer up.
   *
   * The same question `CampaignServiceDemandGen` asks, about a later set of channels: does the
   * DEPLOYED campaign-service understand `googleAdsConfig.channel` values beyond `search` and
   * `demand-gen`? Those three ship with linuxfoundation/lfx-v2-campaign-service#272.
   *
   * The failure it prevents depends on HOW old that service is, and the two cases differ:
   *
   *   - Before LFXV2-3257 there is no `channel` field to decode. Go's JSON decoder drops the
   *     unknown key, the dispatcher builds its default SEARCH campaign — real budget, no
   *     keywords, and per its own `googleAdsConfig.Keywords` doc it "can never serve" — and the
   *     job reports SUCCESS. The wrong campaign is found later in Google Ads, money spent. This
   *     silent case is the one `CampaignServiceDemandGen` was written for.
   *   - From LFXV2-3257 the field exists and an unrecognised value is REFUSED by name
   *     (`unsupported channel "performance-max" (want "search" or "demand-gen")`) before Google
   *     is contacted, so nothing is created and nothing is charged. Noisy, not silent.
   *
   * Default-deny covers both, because nothing on this side can tell the two apart: there is no
   * version endpoint, and a successful create proves nothing about WHICH channel it created.
   *
   * SEPARATE from the Demand Gen flag rather than widened into it. A deployment running
   * LFXV2-3257 has had Demand Gen for months and its flag is on; folding these three into that
   * same flag would turn them on everywhere Demand Gen already is, which is precisely the
   * guess this mechanism exists to avoid. OFF by default.
   */
  CampaignServiceGoogleChannels = 'LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_CHANNELS',

  /**
   * Gates the per-platform Bidding control in the create flow (#3299): Automatic or Manual with a
   * max CPC bid, sent as `bidding` on `linkedInConfig`, `metaConfig`, `microsoftConfig` and
   * `redditConfig`. Not Google Ads, which has its own bidding plan.
   *
   * A CAPABILITY flag, like `CampaignServiceDemandGen`: it says the DEPLOYED campaign-service
   * understands `bidding` (linuxfoundation/lfx-v2-campaign-service#332). An older one drops the
   * unknown key — Go's decoder ignores it — and creates every campaign on automatic bidding, so a
   * Manual choice would be silently lost and the job would report success. Turn it on only once
   * #332 is deployed in the target environment.
   *
   * Only meaningful while the create cutover is on (`cutoverOwnsCreate`): the legacy creator does
   * not read `bidding` either, which is why the capability the client sees
   * (`CampaignListResult.biddingEnabled`) needs both. With it off the control is hidden and the
   * create route refuses a request that carries `bidding` rather than dropping it.
   *
   * Turning it back off strands nothing: campaigns already created keep the bidding they were
   * created with, and new creates are automatic again. OFF by default. Same accepted values as the
   * flags above.
   */
  CampaignServiceBidding = 'LFX_CUTOVER_CAMPAIGN_SERVICE_BIDDING',

  /**
   * Applies the create flow's flight dates to Microsoft Ads, sent as `startDate` and `endDate`
   * (`"YYYY-MM-DD"`) on `microsoftConfig` — the same keys and format `metaConfig` carries.
   *
   * A CAPABILITY flag, like `CampaignServiceBidding`: it says the DEPLOYED campaign-service
   * understands the two keys and sets them on the Microsoft ad group
   * (linuxfoundation/lfx-v2-campaign-service#409). An older one drops the unknown keys — Go's
   * decoder ignores them — and creates the campaign with no flight, so the dates would be silently
   * lost and the job would report success. Turn it on only once #409 is deployed in the target
   * environment.
   *
   * Only meaningful while the create cutover is on (`cutoverOwnsCreate`): the legacy creator does
   * not read Microsoft dates either, which is why the capability the client sees
   * (`CampaignListResult.microsoftScheduleEnabled`) needs both. With it off the form sends no
   * Microsoft dates and keeps its "ignores the flight dates" warning, and the create route refuses
   * a request that carries either key rather than dropping it.
   *
   * Turning it back off strands nothing: campaigns already created keep their flight, and new
   * creates have none again. OFF by default. Same accepted values as the flags above.
   */
  CampaignServiceMicrosoftSchedule = 'LFX_CUTOVER_CAMPAIGN_SERVICE_MICROSOFT_SCHEDULE',

  /**
   * Sends the Implement tab's Microsoft negative keywords at create, as `microsoftConfig.negativeKeywords` (#7011).
   *
   * A CAPABILITY flag that mirrors campaign-service's own `MICROSOFT_CREATE_NEGATIVE_KEYWORDS_ENABLED`: campaign-service
   * refuses a create carrying the list while its flag is off, so the two are set together, in the same environments.
   * Only meaningful while the create cutover is on (`cutoverOwnsCreate`): the legacy creator never reads the list, so
   * the capability the client sees (`CampaignListResult.microsoftNegativeKeywordsEnabled`) needs both. With it off the
   * Microsoft section shows no negatives editor and the create route refuses a request carrying the list. Turning it
   * back off strands nothing: campaigns already created keep their negatives. OFF by default.
   */
  CampaignServiceMicrosoftNegativeKeywords = 'LFX_CUTOVER_CAMPAIGN_SERVICE_MICROSOFT_NEGATIVE_KEYWORDS',

  /**
   * Offers X (`twitter-ads`) in the create flow: the Plan picker lets it be chosen and the
   * Implement tab builds a `twitterConfig` (budget, flight dates, an authored promoted-only tweet,
   * an optional tweet image and, with `CampaignServiceBidding`, a bidding choice).
   *
   * A PRODUCT switch more than a capability one: every campaign-service from v1.0.21 dispatches an
   * X create (`TwitterDispatcher`), so turning it on is a decision to let operators create X
   * campaigns, not a wait for a release. Two things it does not change, and both are deliberate:
   * the static `disabled: true` on X in `CAMPAIGN_PLATFORMS`, which stays the default every client
   * falls back to, and the Monitor tab, which offers X on `monitorable` whatever this says.
   *
   * Only meaningful while the create cutover is on (`cutoverOwnsCreate`): the legacy creator has no
   * X path at all, so the capability the client sees (`CampaignListResult.twitterCreateEnabled`)
   * needs both. With it off X stays "Coming soon" in the picker, and the create route refuses a
   * request carrying `twitterConfig` or selecting `twitter-ads` with a 400 naming the field.
   *
   * Turning it back off strands nothing: X campaigns already created stay where they are, paused
   * or live, and are still listed, monitored and pausable. OFF by default. Same accepted values as
   * the flags above.
   */
  CampaignServiceTwitterCreate = 'LFX_CUTOVER_CAMPAIGN_SERVICE_TWITTER_CREATE',

  /**
   * Sends the X section's locations at create, as `twitterConfig.geoTargets` (#7015).
   *
   * A CAPABILITY flag that mirrors campaign-service's own `TWITTER_CREATE_TARGETING_ENABLED`: campaign-service refuses
   * a create carrying the list while its flag is off, so the two are set together, in the same environments. Only
   * meaningful while X create is open (`CampaignServiceTwitterCreate` and the create cutover); the capability the
   * client sees (`CampaignListResult.twitterGeoTargetsEnabled`) needs all three. With it off the X section shows no
   * location chips, says the campaign has no location targeting, and the create route refuses a request carrying the
   * list. Turning it back off strands nothing: campaigns already created keep their targeting. OFF by default.
   */
  CampaignServiceTwitterGeoTargets = 'LFX_CUTOVER_CAMPAIGN_SERVICE_TWITTER_GEO_TARGETS',

  /**
   * Lets an X create ask for website conversions, as `twitterConfig.goal` WEBSITE_CONVERSIONS (#7021), with the BFF
   * filling `primaryWebEventTag` from `CAMPAIGN_TWITTER_WEB_EVENT_TAG`.
   *
   * A CAPABILITY flag that mirrors campaign-service's own `TWITTER_WEBSITE_CONVERSIONS_ENABLED`: campaign-service
   * refuses a create carrying the goal while its flag is off, so the two are set together, in the same environments.
   * Only meaningful while X create is open (`CampaignServiceTwitterCreate`) and a valid tag is configured. With it off,
   * an events brief's X campaign stays on website clicks and the X section says why. OFF by default.
   */
  CampaignServiceTwitterWebsiteConversions = 'LFX_CUTOVER_CAMPAIGN_SERVICE_TWITTER_WEBSITE_CONVERSIONS',

  /**
   * Offers the Meta Instagram account id and the EU Digital Services Act beneficiary/payor in the
   * create flow, sent as `metaConfig.instagramUserId`, `dsaBeneficiary` and `dsaPayor`.
   *
   * A CAPABILITY flag, like `CampaignServiceMicrosoftSchedule`: it says the DEPLOYED campaign-service
   * applies the launch-readiness rules (linuxfoundation/lfx-v2-campaign-service#414) — it refuses with a 400 a Meta create whose
   * geo targets include an EU country without both disclosures, or that carries a one-sided pair
   * or a malformed Instagram id. With it on, the form asks for the Instagram id when an Instagram
   * placement is enabled and for both disclosures when an EU or EEA country is targeted, and blocks Create
   * until they are filled in.
   *
   * Only meaningful while the create cutover is on (`cutoverOwnsCreate`); the capability the client
   * sees (`CampaignListResult.metaInstagramDsaEnabled`) needs both. With it off the form shows none
   * of the three inputs and sends none of the keys, and the create route refuses a request that
   * carries any of them. Turning it back off strands nothing: campaigns already created keep their
   * disclosures. OFF by default. Same accepted values as the flags above.
   */
  CampaignServiceMetaInstagramDsa = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_INSTAGRAM_DSA',

  /**
   * Replaces the Implement tab's typed postal-code geo target id with a SEARCH of Google's geo target
   * table, served by `GET /api/campaigns/google/geo-targets`.
   *
   * A CAPABILITY flag, like `CampaignServiceMicrosoftSchedule`: it says the DEPLOYED campaign-service
   * has `GET /projects/{project_id}/google-ads/geo-targets`
   * (linuxfoundation/lfx-v2-campaign-service#411). An older one has no such route, so every search
   * would fail. Turn it on only once #411 is released and deployed in the target environment.
   *
   * Only meaningful while the create cutover is on (`cutoverOwnsCreate`): postal-code ids reach the
   * campaign only on the campaign-service road, which is why the capability the client sees
   * (`CampaignListResult.googleGeoSearchEnabled`) needs both. With it off the tab keeps the typed-id
   * box and the search route answers 404 as if it were not mounted.
   *
   * Turning it back off strands nothing: ids already picked stay on the draft and dispatch as typed
   * ones do. OFF by default. Same accepted values as the flags above.
   */
  CampaignServiceGoogleGeoSearch = 'LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_GEO_SEARCH',

  /**
   * Google location targeting mode (I8 part 2, #6557, linuxfoundation/lfx-v2-campaign-service#700): accept
   * `geoTargetType`, sent as `googleAdsConfig.geoTargetType` — `presence` (people in or regularly in the
   * targeted locations, the default) or `presence-or-interest` (also people searching for or interested in
   * them), on every Google channel.
   *
   * A CAPABILITY flag, like `CampaignServiceGoogleGeoSearch`: it says the DEPLOYED campaign-service is
   * a release that includes linuxfoundation/lfx-v2-campaign-service#700 (none yet after v1.0.46). An older one refuses it, so every create that
   * carries it would fail. Only meaningful on the campaign-service create path (`cutoverOwnsCreate`): the
   * legacy creator ignores it. Off (the default), the Implement tab offers no choice and the create route
   * refuses the field with a 400, never dropping it, since dropping it would quietly narrow the campaign to
   * `presence`. A request field only, so flipping it back strands nothing. Same accepted values as the flags
   * above.
   */
  CampaignServiceGoogleGeoTargetType = 'LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_GEO_TARGET_TYPE',

  /**
   * Offers the countdown-to-the-event headline on a Google Search create (G12, #7529), sent as
   * `googleAdsConfig.headlineCountdown`.
   *
   * A CAPABILITY flag, like `CampaignServiceGoogleGeoTargetType`: it says the DEPLOYED campaign-service is a
   * release that includes linuxfoundation/lfx-v2-campaign-service#916 AND has its own
   * `GOOGLE_ADS_COUNTDOWN_ENABLED` on. Without both, campaign-service refuses the field, so every create
   * that carries it would fail. Only meaningful on the campaign-service create path (`cutoverOwnsCreate`).
   * Off (the default), the Implement tab offers no toggle and the create route refuses the field with a
   * 400, never dropping it. A request field only, so flipping it back strands nothing. Same accepted values
   * as the flags above.
   */
  CampaignServiceGoogleCountdown = 'LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_COUNTDOWN',

  /**
   * Google campaign total budget (G16, #7574, linuxfoundation/lfx-v2-campaign-service#958): accept
   * `googleLifetimeBudget`, sent as `googleAdsConfig.lifetimeBudget` — the budget is the total for the flight, not a
   * daily amount, on Search, Performance Max and Demand Gen.
   *
   * A CAPABILITY flag, like `CampaignServiceGoogleKeywordAdd` and `CampaignServiceGoogleFrequencyCap`: it says the
   * DEPLOYED campaign-service includes #956 with `GOOGLE_ADS_TOTAL_BUDGET_ENABLED` on. Otherwise campaign-service
   * refuses the field, so every create that carries it would fail. Only meaningful on the campaign-service create path
   * (`cutoverOwnsCreate`). Off (the default), the Implement tab offers no total budget and the create route refuses the
   * field with a 400, never dropping it, since dropping it would spend the total every day. A request field only, so
   * flipping it back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceGoogleTotalBudget = 'LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_TOTAL_BUDGET',

  /**
   * Google Demand Gen channel controls (G14, #7591, linuxfoundation/lfx-v2-campaign-service#967): accept
   * `googleDemandGenChannels`, sent as `googleAdsConfig.demandGenChannels` — the channels every Demand Gen ad group
   * serves on (YouTube in-stream, in-feed, Shorts, Discover, Gmail, Display), Demand Gen only.
   *
   * A CAPABILITY flag, like `CampaignServiceGoogleFrequencyCap`: it says the DEPLOYED campaign-service includes #967
   * with `GOOGLE_ADS_DEMAND_GEN_CHANNELS_ENABLED` on. Otherwise campaign-service refuses the field, so every create that
   * carries it would fail. Only meaningful on the campaign-service create path (`cutoverOwnsCreate`). Off (the
   * default), the Implement tab offers no channel choice and the create route refuses the field with a 400, never
   * dropping it, since dropping it would serve on channels the operator turned off. A request field only, so flipping
   * it back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceGoogleDemandGenChannels = 'LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_DEMAND_GEN_CHANNELS',

  /**
   * Google combined audiences on Display (#7603, linuxfoundation/lfx-v2-campaign-service#972): accept
   * `displayAudiences.combinedAudiences` and each `displayAdGroups` entry's `combinedAudiences`, sent as
   * `googleAdsConfig.combinedAudiences` — existing combined audiences of the shared Google Ads account, targeted on the
   * Display ad group. Display only, and, like the other account-owned Display audiences, LF marketing only.
   *
   * A CAPABILITY flag, like `CampaignServiceGoogleKeywordAdd`: it says the DEPLOYED campaign-service includes #972 with
   * `GOOGLE_ADS_COMBINED_AUDIENCES_ENABLED` on. Otherwise campaign-service refuses the field, so every create that
   * carries it would fail. Only meaningful on the campaign-service create path (`cutoverOwnsCreate`). Off (the default),
   * the Implement tab offers no combined audience picker and the create route refuses the field with a 400, never
   * dropping it, since dropping it would target a wider audience than was picked. A request field only, so flipping it
   * back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceGoogleCombinedAudiences = 'LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_COMBINED_AUDIENCES',

  /**
   * Google Display frequency cap (G13, #7531, linuxfoundation/lfx-v2-campaign-service#920): accept `googleFrequencyCap`,
   * sent as `googleAdsConfig.frequencyCap` — at most N impressions per person per day, week or month, Display only.
   *
   * A CAPABILITY flag, like `CampaignServiceGoogleGeoTargetType`: it says the DEPLOYED campaign-service includes #920
   * with `GOOGLE_ADS_FREQUENCY_CAP_ENABLED` on. Otherwise campaign-service refuses the field, so every create that
   * carries it would fail. Only meaningful on the campaign-service create path (`cutoverOwnsCreate`). Off (the
   * default), the Implement tab offers no cap and the create route refuses the field with a 400, never dropping it,
   * since dropping it would show the ads more often than asked. A request field only, so flipping it back strands
   * nothing. Same accepted values as the flags above.
   */
  CampaignServiceGoogleFrequencyCap = 'LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_FREQUENCY_CAP',

  /**
   * Google content suitability (G15, #7592, linuxfoundation/lfx-v2-campaign-service#970): accept
   * `googleExcludedContentLabels`, sent as `googleAdsConfig.excludedContentLabels` — Google content labels (sexually
   * suggestive, death and tragedy, sensitive social issues, …) the campaign's ads stay away from, on Display and Demand
   * Gen only.
   *
   * A CAPABILITY flag, like `CampaignServiceGoogleFrequencyCap`: it says the DEPLOYED campaign-service includes #970
   * with `GOOGLE_ADS_CONTENT_SUITABILITY_ENABLED` on. Otherwise campaign-service refuses the field, so every create that
   * carries it would fail. Only meaningful on the campaign-service create path (`cutoverOwnsCreate`). Off (the
   * default), the Implement tab offers no content exclusions and the create route refuses the field with a 400, never
   * dropping it, since dropping it would show the ads beside the excluded content. A request field only, so flipping it
   * back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceGoogleContentSuitability = 'LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_CONTENT_SUITABILITY',

  /**
   * Google campaign tracking (G34, #7571, linuxfoundation/lfx-v2-campaign-service#960): accept `googleTracking`, sent as
   * `googleAdsConfig.trackingUrlTemplate`, `finalUrlSuffix` and `urlCustomParameters`, on every Google channel.
   *
   * A CAPABILITY flag, like `CampaignServiceGoogleFrequencyCap`: it says the DEPLOYED campaign-service includes #960
   * with `GOOGLE_ADS_TRACKING_ENABLED` on. Otherwise campaign-service refuses the fields, so every create that carries
   * them would fail. Only meaningful on the campaign-service create path (`cutoverOwnsCreate`). Off (the default), the
   * Implement tab offers no Advanced tracking and the create route refuses the field with a 400, never dropping it. A
   * request field only, so flipping it back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceGoogleTracking = 'LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_TRACKING',

  /**
   * Offers an image UPLOAD in the Reddit section of the create flow, sent as
   * `redditConfig.imageAssetId` instead of a pasted `imageUrl` (decision D3).
   *
   * A CAPABILITY flag, like `CampaignServiceBidding`: it says the DEPLOYED campaign-service has
   * creative-asset URL signing configured (`CREATIVE_ASSET_URL_SIGNING_KEY` and
   * `CREATIVE_ASSET_PUBLIC_BASE_URL`, LFXV2-2665). Without them campaign-service refuses every
   * `imageAssetId` with a 400, because Reddit can only fetch an image from a public URL and the
   * signed URL is how a stored asset becomes one. Turn it on only once both are set.
   *
   * Only meaningful while the create cutover is on (`cutoverOwnsCreate`): the legacy creator never
   * reads `imageAssetId`, so the capability the client sees
   * (`CampaignListResult.redditAssetUploadEnabled`) needs both. With it off the upload control is
   * hidden, the upload route refuses, and the create route refuses a request carrying
   * `redditConfig.imageAssetId` rather than dropping it. The pasted image URL is unaffected either
   * way. OFF by default. Same accepted values as the flags above.
   */
  CampaignServiceRedditAssets = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_ASSETS',

  /**
   * Reddit conversion event (#6108 row 2): accept `redditConfig.conversionEvent`, the pixel event a `conversions`
   * campaign optimizes toward (campaign-service #549), and offer its picker on the Implement tab.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service DEPLOYED with `REDDIT_CONVERSION_EVENT_ENABLED` on,
   * since campaign-service refuses the field with a 400 otherwise, and is only meaningful while the create cutover is on
   * (`cutoverOwnsCreate`): the legacy creator ignores it. Off (the default), the picker is hidden and the create route
   * refuses the field with a 400, never dropping it. Keep it off until campaign-service's flag is on and its live probe
   * has passed. A request field only, so flipping it back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceRedditConversionEvent = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_CONVERSION_EVENT',

  /**
   * Reddit custom audiences (#6108 row 1): accept `redditConfig.customAudienceIds` / `excludedCustomAudienceIds`, the
   * audiences on the shared Reddit ad account to target and to exclude (campaign-service #549), and answer
   * `GET /api/campaigns/reddit/custom-audiences` (404 while off).
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service DEPLOYED with `REDDIT_CUSTOM_AUDIENCES_ENABLED` on,
   * since campaign-service refuses both the fields and the read with a 400 otherwise, and is only meaningful while the
   * create cutover is on (`cutoverOwnsCreate`): the legacy creator ignores the fields. Off (the default), the read is not
   * served and the create route refuses either list with a 400, never dropping it. Both are also gated on
   * `global_marketing_ops` on the project, whatever this flag says. Keep it off until campaign-service's flag is on and
   * its live probe has passed. A request field only, so flipping it back strands nothing. Same accepted values as the
   * flags above.
   */
  CampaignServiceRedditCustomAudiences = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_CUSTOM_AUDIENCES',

  /**
   * Reddit retargeting audience create (#7567, linuxfoundation/lfx-v2-campaign-service#951): serves
   * `POST /api/campaigns/reddit/retargeting-audiences` (404 while off), which makes a PIXEL_RETARGETING or
   * ENGAGEMENT_RETARGETING audience on the shared Reddit ad account, and offers "Create audience" beside the Reddit
   * custom-audience picker, which selects the new audience.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service DEPLOYED with `REDDIT_AUDIENCE_CREATE_ENABLED` on,
   * since campaign-service answers 400 "not supported" otherwise, and is only meaningful while the create cutover is on
   * (`cutoverOwnsCreate`). The route is also gated on `global_marketing_ops` on the project, whatever this flag says, and
   * the action shows only where the picker does (LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_CUSTOM_AUDIENCES). Each create makes
   * an audience on Reddit, so flipping it back removes nothing already made. Same accepted values as the flags above.
   */
  CampaignServiceRedditAudienceCreate = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_AUDIENCE_CREATE',

  /**
   * Reddit targeting exclusions (#6108 row 3, linuxfoundation/lfx-v2-campaign-service#549): accept
   * `redditConfig.excludedSubreddits` and `redditConfig.excludedGeoTargets`, the ad group's excluded communities and
   * countries.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service DEPLOYED with `REDDIT_TARGETING_EXCLUSIONS_ENABLED`
   * on, since campaign-service refuses the fields with a 400 otherwise, and is only meaningful on the campaign-service
   * create path (`cutoverOwnsCreate`): the legacy creator ignores them. Off (the default), the create route refuses them
   * with a 400, never dropping them. Keep it off until campaign-service's flag is on and probed. Request fields only, so
   * flipping it back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceRedditTargetingExclusions = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_TARGETING_EXCLUSIONS',

  /**
   * Reddit regions, cities and DMAs (#6108 row 7, linuxfoundation/lfx-v2-campaign-service#549): accept
   * `redditConfig.subCountryGeoTargets`, Reddit geolocation ids such as `US-CA` (region), `CA:6167865` (city) and `662`
   * (DMA), sent beside the countries in the ad group's targeting.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service DEPLOYED with `REDDIT_SUBCOUNTRY_GEO_ENABLED` on,
   * since campaign-service refuses the field with a 400 otherwise, and is only meaningful on the campaign-service create
   * path (`cutoverOwnsCreate`): the legacy creator ignores it. Off (the default), the create route refuses it with a 400,
   * never dropping it. Keep it off until campaign-service's flag is on and probed. A request field only, so flipping it
   * back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceRedditSubCountryGeo = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_SUBCOUNTRY_GEO',

  /**
   * Reddit targeting search (D24, linuxfoundation/lfx-v2-campaign-service#875): `GET /api/campaigns/reddit/targeting-search`
   * answers, so the Implement tab picks Reddit regions, cities and DMAs, and interests, by name instead of typed ids.
   *
   * A CAPABILITY flag that follows campaign-service's `REDDIT_TARGETING_LOOKUP_ENABLED`: it changes no request field.
   * REQUIRES campaign-service DEPLOYED with that flag on, since campaign-service answers 400 otherwise, and is only
   * meaningful on the campaign-service create path (`cutoverOwnsCreate`). Each kind also needs the list it fills:
   * locations the sub-country flag, interests the targeting resolution flag. Served as `redditTargetingLookupEnabled`.
   * Off (the default), the route answers 404 and the typed-id field and typed interests stay as they are. A read only,
   * so flipping it back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceRedditTargetingLookup = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_TARGETING_LOOKUP',

  /**
   * Reddit target cost and cost cap (D11, linuxfoundation/lfx-v2-campaign-service#883): accept `targetCost` and `costCap`
   * as `redditConfig.bidding.strategy`, each with `bidAmount`, on top of automatic bidding.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service DEPLOYED with `REDDIT_BID_STRATEGIES_ENABLED` on,
   * since campaign-service refuses both strategies with a 400 otherwise, and is only meaningful with the bidding
   * capability on the campaign-service create path: the legacy creator ignores `bidding`. Off (the default), the create
   * route refuses both, never dropping them. Keep it off until campaign-service's flag is on and probed. A request field
   * only, so flipping it back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceRedditBidStrategies = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_BID_STRATEGIES',

  /**
   * Reddit community and interest resolution (#6108 row 4, linuxfoundation/lfx-v2-campaign-service#573): campaign-service
   * resolves `redditConfig.subreddits` and `interests` to Reddit's own names and ids before anything is created, and
   * refuses an unknown one with a 400. Off there, Reddit refuses interest labels and the create quietly retries without
   * communities AND interests.
   *
   * A CAPABILITY flag that follows campaign-service's `REDDIT_TARGETING_RESOLUTION_ENABLED`: it changes no request field.
   * It is served as `redditTargetingResolutionEnabled`, which the Implement tab reads to offer the two lists for editing,
   * since an edit is only kept when campaign-service resolves it. While off (the default), the lists stay the brief's,
   * read-only, and edits a draft kept are not sent. Keep it off
   * until campaign-service's flag is on and probed. Same accepted values as the flags above.
   */
  CampaignServiceRedditTargetingResolution = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_TARGETING_RESOLUTION',

  /**
   * Reddit placements, devices and expansion (#6108 row 5, linuxfoundation/lfx-v2-campaign-service#549): accept
   * `redditConfig.placements` (`FEED`, `COMMENTS_PAGE`), `redditConfig.platforms` (`DESKTOP`, `MOBILE_NATIVE`,
   * `MOBILE_WEB`) and `redditConfig.expandTargeting`, the ad group's placements, devices and audience expansion.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service DEPLOYED with `REDDIT_PLACEMENT_TARGETING_ENABLED`
   * on, since campaign-service refuses any of the three with a 400 otherwise (`expandTargeting` even when true), and is
   * only meaningful on the campaign-service create path (`cutoverOwnsCreate`): the legacy creator ignores them. Off (the
   * default), the create route refuses them with a 400, never dropping them. Keep it off until campaign-service's flag is
   * on and probed. Request fields only, so flipping it back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceRedditPlacements = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_PLACEMENTS',

  /**
   * Reddit daily budgets (#6108 row 5, linuxfoundation/lfx-v2-campaign-service#549): accept `redditConfig.budgetType`
   * (`lifetime` or `daily`; omitted is lifetime), which decides whether `budgetUsd` is spent over the flight or per day.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service DEPLOYED with `REDDIT_DAILY_BUDGET_ENABLED` on, since
   * campaign-service refuses the field with a 400 otherwise (`lifetime` included), and is only meaningful on the
   * campaign-service create path (`cutoverOwnsCreate`): the legacy creator ignores it. Off (the default), the create
   * route refuses it with a 400, never dropping it. Keep it off until campaign-service's flag is on and probed. A request
   * field only, so flipping it back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceRedditDailyBudget = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_DAILY_BUDGET',

  /**
   * Reddit one ad per variant (#6108 row 6, linuxfoundation/lfx-v2-campaign-service#549): a create that authors its post
   * (`redditConfig.imageUrl` or `imageAssetId`, no `postUrl`) with 2 to 5 `redditConfig.variants` makes one promoted post
   * and one ad per variant, so the variants' headlines become editable.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service DEPLOYED with `REDDIT_AD_PER_VARIANT_ENABLED` on, and
   * is only meaningful on the campaign-service create path (`cutoverOwnsCreate`). Unlike the flags above it gates no new
   * field: creates already carry the brief's variants, so off (the default) changes nothing and refuses nothing. On, the
   * create route refuses, never trims, a create campaign-service would refuse: more than 5 variants, or a blank or
   * over-300-character headline. Keep it off until campaign-service's flag is on and probed. Request rules only, so
   * flipping it back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceRedditAdPerVariant = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_AD_PER_VARIANT',

  /**
   * Reddit gender, language and dayparting (#6108 row 9, linuxfoundation/lfx-v2-campaign-service#549): accept
   * `redditConfig.gender` (`FEMALE` or `MALE`), `redditConfig.languages` (ISO 639-1 codes from Reddit's list) and
   * `redditConfig.schedule` (weekly `{startDay, startHour, endDay, endHour}` windows, at most 50), the ad group's gender
   * and language targeting and the campaign's delivery schedule.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service DEPLOYED with
   * `REDDIT_GENDER_LANGUAGE_DAYPARTING_ENABLED` on, since campaign-service refuses any of the three with a 400 otherwise
   * (a blank gender included), and is only meaningful on the campaign-service create path (`cutoverOwnsCreate`): the
   * legacy creator ignores them. Off (the default), the create route refuses them with a 400, never dropping them. Keep
   * it off until campaign-service's flag is on and probed. Request fields only, so flipping it back strands nothing. Same
   * accepted values as the flags above.
   */
  CampaignServiceRedditGenderLanguageDayparting = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_GENDER_LANGUAGE_DAYPARTING',

  /**
   * Reddit video posts (#6108 row 8, linuxfoundation/lfx-v2-campaign-service#549): a create may carry
   * `redditConfig.videoAssetId` (a stored video/mp4) and `thumbnailAssetId` (a stored PNG or JPEG), and the creative-asset
   * upload takes an MP4 for it.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service DEPLOYED with `REDDIT_VIDEO_ENABLED` on, since
   * campaign-service refuses both fields with a 400 otherwise. Reddit fetches the video and thumbnail from signed URLs,
   * so it is only meaningful together with `CampaignServiceRedditAssets` (URL signing configured) on the campaign-service
   * create path; `canSetRedditVideo` needs all three. Off (the default), the create route refuses either field, never
   * drops it. On, it refuses what campaign-service would: a thumbnail without a video or a video without one, a video
   * beside `postUrl`, `imageUrl` or `imageAssetId`, a video with 2 or more variants while one ad per variant is on, an id
   * that is not a UUID, or the same id twice. Request fields only, so flipping it back strands nothing. Same accepted
   * values as the flags above.
   */
  CampaignServiceRedditVideo = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_VIDEO',

  /**
   * Reddit carousel posts (#7481, linuxfoundation/lfx-v2-campaign-service#661): a create may carry
   * `redditConfig.carouselCards`, 2 to 6 cards each naming a stored PNG or JPEG of the brief, a headline and a destination.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service DEPLOYED with `REDDIT_CAROUSEL_ENABLED` on, since it
   * refuses the field with a 400 otherwise. Reddit fetches each card's image from a signed URL, so `canSetRedditCarousel`
   * also needs `CampaignServiceRedditAssets`. Off (the default), the create route refuses the field, never drops it. On,
   * it refuses what campaign-service would (`redditCarouselRefusal`). Request fields only, so flipping it back strands
   * nothing. Same accepted values as the flags above.
   */
  CampaignServiceRedditCarousel = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_CAROUSEL',

  /**
   * Reddit pixel list (#6108 row 5, linuxfoundation/lfx-v2-campaign-service#549): answer
   * `GET /api/campaigns/reddit/pixels` (404 while off), the conversion pixels on the Reddit ad account a create uses, so a
   * picker can fill the existing `redditConfig.conversionPixelId`. Choosing a pixel stays gated by
   * `CampaignServiceRedditConversionPixel`; this flag serves the read only.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service DEPLOYED with `REDDIT_PIXEL_LIST_ENABLED` on, since
   * campaign-service refuses the read with a 400 otherwise, and only meaningful on the campaign-service create path
   * (`cutoverOwnsCreate`). The read is also gated on `global_marketing_ops` on the project, whatever this flag says,
   * because the ad account is shared by every foundation. A read only, so flipping it back strands nothing. Same accepted
   * values as the flags above.
   */
  CampaignServiceRedditPixelList = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_PIXEL_LIST',

  /**
   * Reddit results by ad group and by ad on the Monitor (#7494, linuxfoundation/lfx-v2-campaign-service#890): the
   * Reddit audience panel offers an "Ad groups and ads" set, read as `dimensions=ad_group&dimensions=ad`.
   *
   * A CAPABILITY flag: REQUIRES campaign-service DEPLOYED with `REDDIT_AUDIENCE_AD_DIMENSIONS_ENABLED` on, which answers
   * both with a 400 otherwise. Off (the default), the panel does not offer the set and the audience route refuses either
   * dimension before any round trip. A read only, so flipping it back strands nothing. Same accepted values as the flags
   * above.
   */
  CampaignServiceRedditAdResults = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_AD_RESULTS',

  /**
   * Reddit post options (#7477, linuxfoundation/lfx-v2-campaign-service#853, #859, #855): accept
   * `redditConfig.allowComments` (comments on the authored post), `redditConfig.displayUrl` (the URL shown in place of the
   * destination) and `redditConfig.attributionWindow` (the conversions attribution window), one flag each.
   *
   * CAPABILITY flags of the Bidding kind: each REQUIRES campaign-service DEPLOYED with its own `REDDIT_ALLOW_COMMENTS_ENABLED`,
   * `REDDIT_DISPLAY_URL_ENABLED` or `REDDIT_ATTRIBUTION_WINDOW_ENABLED` on, since campaign-service refuses the field with a
   * 400 otherwise, and is only meaningful on the campaign-service create path (`cutoverOwnsCreate`): the legacy creator
   * ignores them. Off (the default), the create route refuses the field with a 400, never dropping it. Request fields
   * only, so flipping one back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceRedditAllowComments = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_ALLOW_COMMENTS',
  CampaignServiceRedditDisplayUrl = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_DISPLAY_URL',
  CampaignServiceRedditAttributionWindow = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_ATTRIBUTION_WINDOW',

  /**
   * Reddit traffic goal (#7560, linuxfoundation/lfx-v2-campaign-service#942): accept `redditConfig.trafficGoal` (`CLICKS`
   * only, a traffic campaign's optimization goal) on a traffic create. The Implement tab does not send it (#7861): Reddit
   * refuses `LANDING_PAGE_VISIT`, the only other goal, so the create route refuses that one whatever this flag says.
   *
   * CAPABILITY flag of the Bidding kind: REQUIRES campaign-service DEPLOYED with `REDDIT_TRAFFIC_GOAL_ENABLED` on, since
   * campaign-service refuses the field with a 400 otherwise, and is only meaningful on the campaign-service create path
   * (`cutoverOwnsCreate`): the legacy creator ignores it. Off (the default), the create route refuses the field with a
   * 400, never dropping it. A request field only, so flipping it back strands nothing. Same accepted values as the flags
   * above.
   */
  CampaignServiceRedditTrafficGoal = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_TRAFFIC_GOAL',

  /**
   * Reddit third-party trackers (D14, linuxfoundation/lfx-v2-campaign-service#861) and region, city and DMA exclusions (D12,
   * #865): accept `redditConfig.eventTrackers` and `redditConfig.excludedSubCountryGeoTargets`, one flag each.
   *
   * CAPABILITY flags of the Bidding kind: each REQUIRES campaign-service DEPLOYED with its own
   * `REDDIT_EVENT_TRACKERS_ENABLED` or `REDDIT_SUBCOUNTRY_EXCLUSIONS_ENABLED` on, since campaign-service refuses the field
   * with a 400 otherwise, and is only meaningful on the campaign-service create path (`cutoverOwnsCreate`). Off (the
   * default), the create route refuses the field with a 400, never dropping it. Request fields only, so flipping one back
   * strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceRedditEventTrackers = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_EVENT_TRACKERS',
  CampaignServiceRedditSubCountryExclusions = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_SUBCOUNTRY_EXCLUSIONS',

  /**
   * Reddit negative keywords at create (linuxfoundation/lfx-v2-campaign-service#901), per-ad-group budgets with campaign
   * budget optimization off, and the campaign spend cap (#902): accept `redditConfig.negativeKeywords`, `adGroupBudgets`
   * and `spendCap`, one flag each.
   *
   * CAPABILITY flags of the Bidding kind: each REQUIRES campaign-service DEPLOYED with its own
   * `REDDIT_NEGATIVE_KEYWORDS_AT_CREATE_ENABLED`, `REDDIT_ADGROUP_BUDGETS_ENABLED` or `REDDIT_SPEND_CAP_ENABLED` on, since
   * campaign-service refuses the field with a 400 otherwise, and is only meaningful on the campaign-service create path
   * (`cutoverOwnsCreate`). Off (the default), the create route refuses the field with a 400, never dropping it, and the
   * Implement tab hides its control and holds Create on a draft that holds a value. Request fields only, so flipping one
   * back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceRedditNegativeKeywordsAtCreate = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_NEGATIVE_KEYWORDS_AT_CREATE',
  CampaignServiceRedditAdGroupBudgets = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_ADGROUP_BUDGETS',
  CampaignServiceRedditSpendCap = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_SPEND_CAP',

  /**
   * The Reddit lead generation objective (#7563, linuxfoundation/lfx-v2-campaign-service#946): accept
   * `redditConfig.objective` `lead_generation`, Reddit's LEAD_GENERATION objective as an offsite lead campaign that
   * optimizes toward the pixel's LEAD event, and offer "Lead Generation" in the Implement tab's Reddit objective select.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service DEPLOYED with `REDDIT_LEAD_GENERATION_ENABLED` on,
   * since campaign-service refuses the objective with a 400 otherwise, and is only meaningful on the campaign-service
   * create path (`cutoverOwnsCreate`). Off (the default), the select offers today's four objectives and the create route
   * refuses the objective with a 400, never dropping it. A request value only, so flipping it back strands nothing
   * already created. Same accepted values as the flags above.
   */
  CampaignServiceRedditLeadGeneration = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_LEAD_GENERATION',

  /**
   * Reddit manual CPM and CPV15 bids (#7562, linuxfoundation/lfx-v2-campaign-service#943): with `redditConfig.adGroupBudgets`,
   * a `bidding` of `{strategy: "manual", bidAmount}` on the awareness objective (CPM, 3.50 to 100) or on video_views with
   * `videoGoal` VIDEO_VIEW_15S (CPV15), beside the max CPC on traffic.
   *
   * CAPABILITY flag of the Bidding kind: REQUIRES campaign-service DEPLOYED with `REDDIT_MANUAL_CPM_CPV_ENABLED` on, since
   * campaign-service refuses such a bid with a 400 otherwise, and is only meaningful on the campaign-service create path
   * (`cutoverOwnsCreate`). Off (the default), the Bidding control offers manual on Traffic only and the create route refuses
   * a manual bid on any other objective with campaign-service's own 400, never dropping it. A request field only, so
   * flipping it back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceRedditManualCpmCpv = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_MANUAL_CPM_CPV',

  /**
   * Offers a stored-image LIBRARY in each Google creative image slot — upload an image into the
   * brief's library, or pick a stored one that fits the slot — sent as `{ imageAssetId }` entries in
   * the slot's own array beside any pasted image URLs (`demandGenCreative.logoImages`,
   * `performanceMaxCreative.marketingImages` and the rest).
   *
   * A CAPABILITY flag like `CampaignServiceRedditAssets`, but it asserts something DIFFERENT, and
   * the difference matters enough to state rather than inherit. It does NOT say URL signing is
   * configured: Google's dispatch path reads the stored bytes and POSTs them base64-encoded to
   * `assets:mutate`, so no URL ever leaves the service and the signing settings are irrelevant to
   * it (`internal/dispatch/googleads_creative_assets.go` and `googleads_image_ref.go` hold no signer
   * reference; the only signing gate in the repo is Reddit's `checkRedditAssetChoice`). What it says
   * is that the DEPLOYED campaign-service resolves Google creative asset ids, which every release
   * from v1.0.21 does (lfx-v2-campaign-service#394). An older one types those arrays as strings and
   * cannot decode an object entry, so its Google create fails rather than launching without the image.
   *
   * It is a SIBLING of the Reddit flag rather than a widening of it so the two can ship
   * independently: they assert different upstream capabilities, and one flag would mean Reddit asset
   * upload could never be enabled without Google's, or the reverse.
   *
   * Only meaningful while the create cutover is on (`cutoverOwnsCreate`): the legacy creator reads
   * no creative key at all, so the capability the client sees
   * (`CampaignListResult.googleAssetUploadEnabled`) needs both. With it off the Google library
   * controls are hidden, Create is blocked while a stored image is still held, and the create route
   * refuses a request carrying a Google `imageAssetId` rather than dropping it; the upload route
   * still admits an upload on any other asset flag's authority. It does NOT gate the brief's asset
   * list, get, plan and delete routes: those are addressed by a campaign-service brief and gate on
   * `CampaignServiceBriefs` like every other brief route, so a deployment running Reddit uploads
   * alone can still read and prune the same library. The pasted image URL is unaffected either way.
   * ON in the chart, like the Meta sibling, because nothing has to be configured on campaign-service
   * first; same accepted values as the flags above.
   */
  CampaignServiceGoogleAssets = 'LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_ASSETS',

  /**
   * Offers an image UPLOAD in the Meta section of the create flow, sent as
   * `metaConfig.variants[].imageAssetId` instead of a pasted image URL.
   *
   * A CAPABILITY flag like `CampaignServiceGoogleAssets`, and it asserts the same kind of thing: no
   * URL signing is involved, because Meta's dispatch path reads the stored bytes and uploads them to
   * the ad account's image library (`internal/dispatch/meta.go`, `resolveVariantAssets`). What it
   * says is that the DEPLOYED campaign-service resolves Meta asset ids, which every release from
   * v1.0.21 does. It is its own flag so Meta uploads can be switched off without touching Reddit's
   * or Google's.
   *
   * Only meaningful while the create cutover is on (`cutoverOwnsCreate`): the legacy creator reads
   * no Meta image at all, so the capability the client sees
   * (`CampaignListResult.metaAssetUploadEnabled`) needs both. With it off the Meta upload control is
   * hidden and the create route refuses a request carrying a Meta `imageAssetId` or
   * `storyImageAssetId` (#7992) rather than dropping it; the upload route still admits an upload on either sibling flag's authority. The
   * pasted image URL is unaffected either way. ON in the chart; same accepted values as the flags
   * above.
   */
  CampaignServiceMetaAssets = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_ASSETS',

  /**
   * Offers an image UPLOAD in the LinkedIn section of the create flow, sent as
   * `linkedInConfig.variants[].imageAssetId` (each variant its own upload).
   *
   * A CAPABILITY flag of the Meta kind: no URL signing is involved, because LinkedIn's dispatch path
   * reads the stored bytes and uploads them once through LinkedIn's Images API, then uses the image
   * URN as each dark post's article thumbnail (`internal/dispatch/linkedin_creative.go`,
   * `resolveLinkedInImages`). What it says is that the DEPLOYED campaign-service resolves LinkedIn
   * asset ids, which every release from v1.0.21 does. Its own flag so LinkedIn uploads can be
   * switched off without touching the other platforms'.
   *
   * Only meaningful while the create cutover is on (`cutoverOwnsCreate`): the legacy creator reads
   * no `imageAssetId`, so the capability the client sees
   * (`CampaignListResult.linkedInAssetUploadEnabled`) needs both. With it off the LinkedIn upload
   * control is hidden and the create route refuses a request carrying a LinkedIn `imageAssetId`
   * rather than dropping it; the upload route still admits an upload on any sibling flag's
   * authority. ON in the chart; same accepted values as the flags above.
   */
  CampaignServiceLinkedInAssets = 'LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_ASSETS',

  /**
   * Lets the LinkedIn section of the create flow choose the ad account a campaign is created in
   * (#5809), sent as `linkedInConfig.adAccountId`. The account list comes from campaign-service's
   * `GET /projects/{projectId}/linkedin-ads/create-account` (`selectable_accounts`, the default
   * first), not from the mounted `linkedin.json`, so it lists exactly what the create accepts.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES lfx-v2-campaign-service#581 (v1.0.37) DEPLOYED,
   * and only offers a choice where that deployment's own `LINKEDIN_ADS_ACCOUNT_SELECTION_ENABLED` is
   * on and the create resolves to the LF system connection. Only a caller holding
   * `global_marketing_ops` on the project is offered the picker; everyone else sees the default
   * account read-only and sends no `adAccountId`. The default account itself is never sent either,
   * because campaign-service requires `global_marketing_ops` for ANY `adAccountId` while its
   * selection flag is on, so an executive director naming the default would get a 403.
   *
   * Only meaningful while the create cutover is on (`cutoverOwnsCreate`). Off (the default),
   * `buildLinkedInConfig` drops `adAccountId` as before and the tab shows the read-only "set by the
   * connection" line. Reads and one request field only, so flipping it back strands nothing. Same
   * accepted values as the flags above.
   */
  CampaignServiceLinkedInAccountSelection = 'LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_ACCOUNT_SELECTION',

  /**
   * LinkedIn call to action (#5764 row 16): accept `linkedInConfig.variants[i].callToAction`, the dark post's button.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service v1.0.38 DEPLOYED with
   * `LINKEDIN_ADS_CALL_TO_ACTION_ENABLED` on, since campaign-service refuses the field with a 400 otherwise, and is only
   * meaningful while the create cutover is on (`cutoverOwnsCreate`). Off (the default), the create route refuses the
   * field with a 400, never dropping it. The ad name and description need no flag, only the cutover. A request field
   * only, so flipping it back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceLinkedInCallToAction = 'LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_CALL_TO_ACTION',

  /**
   * LinkedIn Text Ads (#5764 row 19): accept `linkedInConfig.format: 'text'` with `linkedInConfig.textAds`, a TEXT_AD
   * campaign of headline-and-description ads.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service v1.0.38 DEPLOYED with
   * `LINKEDIN_ADS_TEXT_ADS_ENABLED` on, since campaign-service refuses the format with a 400 otherwise, and is only
   * meaningful while the create cutover and `LFX_CUTOVER_CAMPAIGN_SERVICE_BIDDING` are on (`canCreateWithBidding`):
   * the legacy creator would make a single-image campaign instead, and a text create must carry a manual bid. Off (the default), the create route refuses the format with a 400, never dropping it. A request
   * field only, so flipping it back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceLinkedInTextAds = 'LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_TEXT_ADS',

  /**
   * LinkedIn video ads, LF's "Motion" (#5764 row 18): accept `linkedInConfig.variants[i].videoAssetId`, an MP4 uploaded
   * to the brief, which makes the campaign a SINGLE_VIDEO one.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service v1.0.38 DEPLOYED with `LINKEDIN_ADS_VIDEO_ENABLED`
   * on, since campaign-service refuses the field with a 400 otherwise, and is only meaningful while the LinkedIn creative
   * asset path is on (`canUseLinkedInCreativeAssets`): the legacy creator would make an image campaign instead. Off (the
   * default), the create route refuses the field with a 400, never dropping it. Keep it off until campaign-service's
   * paused video probe has passed (linuxfoundation/lfx-v2-campaign-service#646). A request field only, so flipping it
   * back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceLinkedInVideo = 'LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_VIDEO',

  /**
   * LinkedIn target cost (linuxfoundation/lfx-v2-campaign-service#674): accept `linkedInConfig.bidding.targetAmount`,
   * automatic bidding's target in USD, which campaign-service sends as the campaign's `unitCost`.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service DEPLOYED with `LINKEDIN_ADS_TARGET_COST_ENABLED` on,
   * since campaign-service refuses the field with a 400 otherwise, and is only meaningful while bidding is on
   * (`canCreateWithBidding`): the target travels inside `bidding`. Off (the default), the create route refuses the field
   * with a 400, never dropping it. Keep it off until campaign-service's paused target-cost probe has passed (LinkedIn does
   * not document `unitCost` on a `MAX_*` campaign). A request field only, so flipping it back strands nothing. Same
   * accepted values as the flags above.
   */
  CampaignServiceLinkedInTargetCost = 'LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_TARGET_COST',

  /**
   * LinkedIn custom targeting (#5764 rows 8–11): accept `linkedInConfig.targeting`, the campaign's own include clauses
   * and exclusions in place of the configured targeting profile.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service DEPLOYED with `LINKEDIN_ADS_TARGETING_ENABLED` on,
   * since campaign-service refuses the field with a 400 otherwise, and is only meaningful while the create cutover is on
   * (`cutoverOwnsCreate`): the legacy creator would target the profile instead. Off (the default), the create route
   * refuses the field with a 400, never dropping it. Keep it off in production until the paused-campaign probe
   * (linuxfoundation/lfx-v2-campaign-service#585) has passed. A request field only, so flipping it back strands nothing.
   * Same accepted values as the flags above.
   */
  CampaignServiceLinkedInTargeting = 'LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_TARGETING',

  /**
   * LinkedIn objective and conversion tracking (#5764 rows 2 and 4): accept `linkedInConfig.objective` (`traffic` or
   * `conversions`, campaign-service #582) and `linkedInConfig.conversions` (conversion rule ids, #552), and answer
   * `GET /api/campaigns/linkedin/conversions` for the rules to pick from.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service DEPLOYED with `LINKEDIN_ADS_CONVERSIONS_ENABLED` on,
   * since campaign-service refuses `conversions` (and so a Maximum delivery conversions campaign) with a 400 otherwise,
   * and is only meaningful while the create cutover is on (`cutoverOwnsCreate`): the legacy creator ignores both fields.
   * Off (the default), the create route refuses either field with a 400, never dropping it, and the read answers 404.
   * Keep it off until campaign-service's flag is on and its live probe has passed. A request field only, so flipping it
   * back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceLinkedInConversions = 'LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_CONVERSIONS',

  /**
   * LinkedIn Lead Gen Form campaigns (linuxfoundation/lfx-v2-campaign-service#664): accept `linkedInConfig.objective`
   * `lead_generation` with `linkedInConfig.leadGenForm` and `linkedInConfig.leadGenCallToAction`, and answer
   * `GET /api/campaigns/linkedin/lead-forms` for the forms to pick from.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service DEPLOYED with `LINKEDIN_ADS_LEAD_GEN_ENABLED` on,
   * since campaign-service refuses all three fields (and answers the form read 400) otherwise, and is only meaningful
   * while the create cutover is on (`cutoverOwnsCreate`): the legacy creator ignores them. Off (the default), the create
   * route refuses any of them with a 400, never dropping it, and the read answers 404. Keep it off until campaign-service's
   * flag is on and its paused lead gen probe has passed. A request field only, so flipping it back strands nothing. Same
   * accepted values as the flags above.
   */
  CampaignServiceLinkedInLeadGen = 'LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_LEAD_GEN',

  /**
   * LinkedIn carousel ads (linuxfoundation/lfx-v2-campaign-service#665): accept `linkedInConfig.format` `carousel` with
   * `linkedInConfig.carouselCards` (2 to 10 square images stored for the brief, each with a headline and an optional link)
   * and `linkedInConfig.carouselIntroText`.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service v1.0.44 DEPLOYED with `LINKEDIN_ADS_CAROUSEL_ENABLED`
   * on, since campaign-service refuses the fields with a 400 otherwise, and is only meaningful while the LinkedIn creative
   * asset path is on (`canUseLinkedInCreativeAssets`): each card's image is a brief asset, and the legacy creator would
   * make a single-image campaign instead. Off (the default), the create route refuses the fields with a 400, never
   * dropping them. Keep it off until campaign-service's paused carousel probe has passed. A request field only, so
   * flipping it back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceLinkedInCarousel = 'LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_CAROUSEL',

  /**
   * LinkedIn document ads (linuxfoundation/lfx-v2-campaign-service#665): accept `linkedInConfig.format` `document` with
   * `linkedInConfig.documentAssetId` (a PDF stored for the brief), `documentTitle` and `documentIntroText`, and admit a PDF
   * (`application/pdf`, at most 30 MiB) on the creative-asset upload.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service v1.0.44 DEPLOYED with `LINKEDIN_ADS_DOCUMENT_ENABLED`
   * on, since campaign-service refuses the fields with a 400 otherwise, and is only meaningful while the LinkedIn creative
   * asset path is on (`canUseLinkedInCreativeAssets`): the PDF is a brief asset, and the legacy creator would make a
   * single-image campaign instead. Off (the default), the create route refuses the fields with a 400, never dropping them,
   * and the upload route refuses a PDF without reading it. Keep it off until campaign-service's paused document probe has
   * passed. Request fields only, so flipping it back strands nothing (a stored PDF stays listed). Same accepted values as
   * the flags above.
   */
  CampaignServiceLinkedInDocument = 'LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_DOCUMENT',

  /**
   * Boosting an existing LinkedIn organization post (linuxfoundation/lfx-v2-campaign-service#673): accept
   * `linkedInConfig.format` `boost` with `linkedInConfig.boostPost` (`urn:li:share:<id>` or `urn:li:ugcPost:<id>`).
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES a campaign-service release carrying #673 (after v1.0.44) DEPLOYED with
   * `LINKEDIN_ADS_BOOST_POST_ENABLED` on, since campaign-service refuses the fields with a 400 otherwise, and is only
   * meaningful on the campaign-service create path (`cutoverOwnsCreate`): the legacy creator would make a single-image
   * campaign instead. Off (the default), the create route refuses the fields with a 400, never dropping them. Keep it off
   * until campaign-service's paused boost probe has passed. Request fields only, so flipping it back strands nothing. Same
   * accepted values as the flags above.
   */
  CampaignServiceLinkedInBoost = 'LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_BOOST',

  /**
   * LinkedIn Audience Expansion and the LinkedIn Audience Network (linuxfoundation/lfx-v2-campaign-service#667): accept
   * `linkedInConfig.audienceExpansionEnabled` and `linkedInConfig.offsiteDeliveryEnabled`, each a boolean.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service v1.0.44 DEPLOYED with
   * `LINKEDIN_ADS_DELIVERY_OPTIONS_ENABLED` on, since campaign-service refuses either field (false included) with a 400
   * otherwise, and is only meaningful on the campaign-service create path (`cutoverOwnsCreate`): the legacy creator ignores
   * them. Off (the default), the create route refuses the fields with a 400, never dropping them. Request fields only, so
   * flipping it back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceLinkedInDeliveryOptions = 'LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_DELIVERY_OPTIONS',

  /**
   * LinkedIn creative rotation (linuxfoundation/lfx-v2-campaign-service#963): accept `linkedInConfig.creativeSelection`,
   * `OPTIMIZED` (the best performers shown more, LinkedIn's default) or `ROUND_ROBIN` (rotate evenly).
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES a campaign-service release carrying #963 DEPLOYED with
   * `LINKEDIN_ADS_CREATIVE_ROTATION_ENABLED` on, since campaign-service refuses the field with a 400 otherwise, and is only
   * meaningful on the campaign-service create path (`cutoverOwnsCreate`): the legacy creator ignores it. Off (the default),
   * the create route refuses the field with a 400, never dropping it. Request fields only, so flipping it back strands
   * nothing. Same accepted values as the flags above.
   */
  CampaignServiceLinkedInCreativeRotation = 'LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_CREATIVE_ROTATION',

  /**
   * LinkedIn age, gender and years-of-experience targeting at create (linuxfoundation/lfx-v2-campaign-service#975):
   * accept `ageRanges`, `genders` and `yearsOfExperienceRanges` in `linkedInConfig.targeting`, offered as fixed lists in
   * the Implement tab's custom targeting.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES a campaign-service release carrying #975 DEPLOYED with
   * `LINKEDIN_ADS_EXTRA_TARGETING_FACETS_ENABLED` on, since campaign-service refuses the facets with a 400 otherwise, and is
   * only meaningful on the campaign-service create path (`cutoverOwnsCreate`). Off (the default), the create route refuses
   * the facets with a 400, never dropping them. The live targeting update never carries them. Request fields only, so
   * flipping it back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceLinkedInExtraTargetingFacets = 'LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_EXTRA_TARGETING_FACETS',

  /**
   * LinkedIn Website visits with a manual CPC bid (linuxfoundation/lfx-v2-campaign-service#676): accept
   * `linkedInConfig.objective: "traffic"` with a manual `bidding`, which campaign-service creates as `WEBSITE_VISIT` with
   * `costType` CPC, `optimizationTargetType` NONE and the bid as `unitCost`.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES a campaign-service release carrying #676 DEPLOYED with
   * `LINKEDIN_ADS_TRAFFIC_MANUAL_BID_ENABLED` on, since campaign-service refuses traffic with a manual bid with a 400
   * otherwise, and is only meaningful on the campaign-service create path (`cutoverOwnsCreate`). Off (the default), the
   * create route refuses traffic with a manual bid with a 400, as before. Request fields only, so flipping it back
   * strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceLinkedInTrafficManualBid = 'LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_TRAFFIC_MANUAL_BID',

  /**
   * LinkedIn end-date change on Optimize (LinkedIn brief row L20, #7462): `PATCH /api/campaigns/:campaignId/schedule`,
   * proxied to campaign-service's `update-campaign-schedule` (linuxfoundation/lfx-v2-campaign-service#877), and the
   * **Change end date** control on LinkedIn rows of the Optimize tab.
   *
   * REQUIRES campaign-service v1.0.72 or later DEPLOYED with `LINKEDIN_ADS_SCHEDULE_UPDATE_ENABLED` on, since
   * campaign-service answers every change with a 400 naming that flag otherwise. Off (the default), the route answers 404
   * and the control is hidden. A write lever, not a create field, so flipping it back strands nothing. Same accepted
   * values as the flags above.
   */
  CampaignServiceLinkedInScheduleUpdate = 'LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_SCHEDULE_UPDATE',

  /**
   * Reddit end-date change on Optimize (#7515): the same `PATCH /api/campaigns/:campaignId/schedule` for a request whose
   * `platform` is `reddit-ads`, proxied to the Reddit arm of campaign-service's `update-campaign-schedule`
   * (linuxfoundation/lfx-v2-campaign-service#903), and the **Change end date** control on Reddit rows of the Optimize tab.
   *
   * REQUIRES campaign-service with #903 DEPLOYED with `REDDIT_SCHEDULE_UPDATE_ENABLED` on, since campaign-service answers
   * every Reddit change with a 400 naming that flag otherwise. Off (the default), the route answers 404 for a Reddit
   * change and the control is hidden on Reddit rows; LinkedIn's flag alone governs LinkedIn rows. A write lever, not a
   * create field, so flipping it back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceRedditScheduleUpdate = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_SCHEDULE_UPDATE',

  /**
   * Google Ads flight-date change on Optimize (#7548): the same `PATCH /api/campaigns/:campaignId/schedule` for a request
   * whose `platform` is `google-ads`, with an optional `startDate`, proxied to the Google Ads arm of campaign-service's
   * `update-campaign-schedule` (linuxfoundation/lfx-v2-campaign-service#925), and the **Change end date** control (with an optional start date) on Google
   * Ads rows of the Optimize tab.
   *
   * REQUIRES campaign-service with #925 DEPLOYED with `GOOGLE_ADS_SCHEDULE_UPDATE_ENABLED` on, since campaign-service
   * answers every Google Ads change with a 400 naming that flag otherwise. Off (the default), the route answers 404 for a
   * Google Ads change and the control is hidden on Google Ads rows. A write lever, not a create field, so flipping it back
   * strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceGoogleScheduleUpdate = 'LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_SCHEDULE_UPDATE',

  /**
   * Meta end-date change on Optimize (#7952): the same `PATCH /api/campaigns/:campaignId/schedule` for a request whose
   * `platform` is `meta-ads`, proxied to the Meta arm of campaign-service's `update-campaign-schedule`
   * (linuxfoundation/lfx-v2-campaign-service#979), and the **Change end date** control on Meta rows of the Optimize tab.
   *
   * REQUIRES campaign-service with #979 DEPLOYED with `META_SCHEDULE_UPDATE_ENABLED` on, since campaign-service answers
   * every Meta change with a 400 naming that flag otherwise. Off (the default), the route answers 404 for a Meta change
   * and the control is hidden on Meta rows. A write lever, not a create field, so flipping it back strands nothing. Same
   * accepted values as the flags above.
   */
  CampaignServiceMetaScheduleUpdate = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_SCHEDULE_UPDATE',

  /**
   * Reddit targeting change on Optimize (#7525): `GET` and `PATCH /api/campaigns/:campaignId/targeting` for a request whose
   * `platform` is `reddit-ads`, proxied to the Reddit arm of campaign-service's `get-campaign-targeting` (#912) and
   * `update-campaign-targeting` (linuxfoundation/lfx-v2-campaign-service#909), and the **Change targeting** control on
   * Reddit rows of the Optimize tab.
   *
   * REQUIRES campaign-service with #909 and #912 DEPLOYED with `REDDIT_TARGETING_UPDATE_ENABLED` on, since campaign-service
   * answers every Reddit read and change with a 400 naming that flag otherwise. Off (the default), both routes answer 404
   * for a Reddit request and the control is hidden on Reddit rows; LinkedIn's targeting flag alone governs LinkedIn rows,
   * and neither flag opens the other platform. A write lever, not a create field, so flipping it back strands nothing.
   */
  CampaignServiceRedditTargetingUpdate = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_TARGETING_UPDATE',

  /**
   * Reddit keyword add on Optimize (#7495): `POST /api/campaigns/:campaignId/keyword-targeting/additions`, proxied to
   * campaign-service's `add-keyword-targeting` (linuxfoundation/lfx-v2-campaign-service#891), and the **Add keywords**
   * control in a Reddit row's keyword-targeting panel.
   *
   * REQUIRES a campaign-service release carrying #891 DEPLOYED with `REDDIT_KEYWORD_ADD_ENABLED` and
   * `REDDIT_KEYWORD_TARGETING_WRITES_ENABLED` on, since campaign-service answers every add with a 400 otherwise. Off (the
   * default), the route answers 404 and the control is hidden. A write lever only, so turning it off strands nothing.
   * Same accepted values as the flags above.
   */
  CampaignServiceRedditKeywordAdd = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_KEYWORD_ADD',

  /**
   * Google keyword add on Optimize (G28, #7543): `POST /api/campaigns/:campaignId/google-keywords/additions`, proxied to
   * campaign-service's `add-keyword-targeting` with `keyword_entries` (linuxfoundation/lfx-v2-campaign-service#926), and
   * the **Add keywords** control on Google Search rows of the Optimize tab.
   *
   * REQUIRES a campaign-service release carrying #926 DEPLOYED with `GOOGLE_ADS_KEYWORD_ADD_ENABLED` on, since
   * campaign-service answers every Google add with a 400 otherwise. Off (the default), the route answers 404 and the
   * control is hidden. A write lever only, so turning it off strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceGoogleKeywordAdd = 'LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_KEYWORD_ADD',

  /**
   * Adding one ad to a live Meta campaign (#7959): `POST /api/campaigns/:campaignId/meta-ads`, proxied to campaign-service's
   * `add-meta-ad` (linuxfoundation/lfx-v2-campaign-service#1105, #1125).
   *
   * REQUIRES a campaign-service release carrying both DEPLOYED with `META_AD_ADD_ENABLED` on, since campaign-service
   * answers every add with a 400 otherwise; replacing an ad also needs its `META_AD_PAUSE_ENABLED`. Off (the default), the
   * route answers 404 and the Optimize tab hides **Add ad**. A write lever only, so turning it off strands nothing. Same
   * accepted values as the flags above.
   */
  CampaignServiceMetaAdAdd = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_AD_ADD',

  /**
   * Google bid strategy change on Optimize (G27, #7572): `GET` and `PATCH /api/campaigns/:campaignId/google-bid-strategy`,
   * proxied to campaign-service's `get-/update-google-bid-strategy` (linuxfoundation/lfx-v2-campaign-service#957), and the
   * **Bid strategy** card on Google Ads rows of the Optimize tab.
   *
   * REQUIRES a campaign-service release carrying #957 DEPLOYED with `GOOGLE_ADS_BID_STRATEGY_UPDATE_ENABLED` on, since
   * campaign-service answers every change with a 400 otherwise. Off (the default), both routes answer 404 and the card is
   * hidden. A write lever only, so turning it off strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceGoogleBidStrategyUpdate = 'LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_BID_STRATEGY_UPDATE',

  /**
   * Pausing or resuming ONE Reddit ad group or ad on Optimize (#7524): `GET /api/campaigns/:campaignId/reddit-entities`
   * and `POST /api/campaigns/:campaignId/reddit-{ad-groups|ads}/:entityId/status`, proxied to campaign-service's
   * `list-reddit-entities` (linuxfoundation/lfx-v2-campaign-service#911) and `toggle-reddit-ad-group-status` /
   * `toggle-reddit-ad-status` (#908), and the **Ad groups** control on Reddit rows of the Optimize tab.
   *
   * REQUIRES a campaign-service release carrying #908 and #911 DEPLOYED with `REDDIT_ENTITY_STATUS_ENABLED` on, since
   * campaign-service answers every read and change with a 400 otherwise. Off (the default), the routes answer 404 and the
   * control is hidden. A write lever only, so turning it off strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceRedditEntityStatus = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_ENTITY_STATUS',

  /**
   * Changing ONE Reddit ad's creative on Optimize (#7566): `POST /api/campaigns/:campaignId/reddit-ads/:adId/creative`,
   * proxied to campaign-service's `change-reddit-ad-creative` (linuxfoundation/lfx-v2-campaign-service#950), and the
   * **Change creative** action on ads in the Reddit **Ad groups** panel. campaign-service writes a NEW image post (comments
   * off, no display URL) and points the ad at it.
   *
   * REQUIRES a campaign-service release carrying #950 DEPLOYED with `REDDIT_AD_CREATIVE_UPDATE_ENABLED` on, since
   * campaign-service answers every change with a 400 otherwise, and the panel itself, so
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_ENTITY_STATUS` on too. Applies only while campaign-service owns the create
   * (`cutoverOwnsCreate`). Off (the default), the route answers 404 and the action is hidden. A stored image also needs
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_ASSETS`; without it only an image URL is offered and `imageAssetId` is refused.
   * A write lever only, so turning it off strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceRedditAdCreativeUpdate = 'LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_AD_CREATIVE_UPDATE',

  /**
   * Offers Meta ad set audience targeting on the Implement tab (#5905), sent as `metaConfig.targeting`:
   * age range, gender and Advantage+ audience to every campaign manager, and included/excluded custom
   * audiences (picked from `GET /api/campaigns/meta/custom-audiences`) only to a caller holding
   * `global_marketing_ops` on the project, because the Meta ad account is shared by every foundation.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES linuxfoundation/lfx-v2-campaign-service#550 (v1.0.37)
   * DEPLOYED with its own `META_AUDIENCE_TARGETING_ENABLED` on, since campaign-service refuses any
   * `metaConfig.targeting` with a 400 otherwise. Only meaningful while the create cutover is on
   * (`cutoverOwnsCreate`). Off (the default), the section is hidden, the read answers 404 and the create
   * route refuses a `targeting` block with a 400, so a tab opened while the flag was on must reload. A
   * request field and a read only, so flipping it back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceMetaAudienceTargeting = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_AUDIENCE_TARGETING',

  /**
   * Offer the Meta call to action, conversion event and optimization goal on the Implement tab (#5934),
   * sent as `metaConfig.callToAction`, `conversionEvent` and `optimizationGoal`, one flag each. The goal flag covers
   * only `LINK_CLICKS` and `LANDING_PAGE_VIEWS`; every other goal is on `CampaignServiceMetaMoreOptimizationGoals`.
   *
   * CAPABILITY flags of the Bidding kind: each REQUIRES campaign-service v1.0.38 DEPLOYED with its own
   * `META_CALL_TO_ACTION_ENABLED`, `META_CONVERSION_EVENT_ENABLED` or `META_OPTIMIZATION_GOAL_ENABLED` on,
   * since campaign-service refuses the field with a 400 otherwise, and is only meaningful while the create
   * cutover is on (`cutoverOwnsCreate`). Off (the default), the dropdown is hidden and the create route
   * refuses the field with a 400, never dropping it. A request field only, so flipping one back strands nothing.
   */
  CampaignServiceMetaCallToAction = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_CALL_TO_ACTION',
  CampaignServiceMetaConversionEvent = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_CONVERSION_EVENT',
  CampaignServiceMetaOptimizationGoal = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_OPTIMIZATION_GOAL',

  /**
   * Offer Meta's other optimization goals on the Implement tab (#8094), also sent as `metaConfig.optimizationGoal`. A capability flag
   * like the ones above, the only one these goals need: REQUIRES campaign-service v1.0.80 or later DEPLOYED
   * (lfx-v2-campaign-service#1159) with its `META_MORE_OPTIMIZATION_GOALS_ENABLED` on. Off (the default), the goals are hidden and
   * the create route refuses them.
   */
  CampaignServiceMetaMoreOptimizationGoals = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_MORE_OPTIMIZATION_GOALS',

  /**
   * Offer a conversion event on the Leads objective of the Implement tab (#8095): `metaConfig.conversionEvent` with a `pixelId`, a
   * website leads campaign in place of a lead form. A capability flag that only counts together with `CampaignServiceMetaLeadForms`,
   * which offers the Leads objective itself: REQUIRES campaign-service v1.0.80 or later DEPLOYED (lfx-v2-campaign-service#1134) with its `META_WEBSITE_LEADS_ENABLED` on.
   * Off (the default), the event is hidden under Leads and the create route refuses it.
   */
  CampaignServiceMetaWebsiteLeads = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_WEBSITE_LEADS',

  /**
   * Offer the Meta attribution setting on the Implement tab (#7590), beside the conversion event of a `conversions` create,
   * sent as `metaConfig.attributionSetting` (click-through 1 or 7 days, view-through none or 1 day, engaged-view none or 1 day).
   *
   * A CAPABILITY flag like `CampaignServiceMetaConversionEvent`: it REQUIRES campaign-service with
   * `META_ATTRIBUTION_SETTING_ENABLED` on (lfx-v2-campaign-service#964), which refuses the field with a 400 otherwise, and is
   * only meaningful while the create cutover is on (`cutoverOwnsCreate`). Off (the default), the dropdown is hidden and the
   * create route refuses the field with a 400, never dropping it. A request field only, so flipping it back strands nothing.
   */
  CampaignServiceMetaAttributionSetting = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_ATTRIBUTION_SETTING',

  /**
   * Open the Meta lead form read (`GET /api/campaigns/meta/lead-forms`) and accept `metaConfig.leadFormId` on
   * create (#5940). The Implement tab offers `leads` with a form picker once the UI change lands; until then
   * this flag opens the server half only. Only a caller holding
   * `global_marketing_ops` on the project may read the forms or send one: a project without its own Meta
   * connection uses the shared LF Page, which holds every foundation's forms.
   *
   * A CAPABILITY flag of the Bidding kind: REQUIRES campaign-service v1.0.38 DEPLOYED with its own
   * `META_LEAD_FORMS_ENABLED` on, since campaign-service refuses `leadFormId` and the read with a 400 otherwise.
   * Only meaningful while the create cutover is on (`cutoverOwnsCreate`). Off (the default), `leads` stays
   * hidden, the read answers 404 and the create route refuses a `leadFormId` with a 400. A request field and a
   * read only, so flipping it back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceMetaLeadForms = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_LEAD_FORMS',

  /**
   * Open the Meta pixel read (`GET /api/campaigns/meta/pixels`, 404 while off) and offer the Implement tab's pixel picker
   * in place of the typed Pixel ID box (#7418, Meta brief E6). Answered only on `global_marketing_ops`; anyone else, and
   * any failed read, still types the id. REQUIRES campaign-service v1.0.69 DEPLOYED (`list-meta-pixels`, unflagged
   * upstream). A read only: `metaConfig.pixelId` is sent as before, so flipping it back strands nothing.
   */
  CampaignServiceMetaPixelList = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_PIXEL_LIST',

  /**
   * Open the Instagram account read (`GET /api/campaigns/meta/instagram-accounts`, 404 while off) and offer the Implement
   * tab's picker in place of the typed Instagram account ID box (#8104), which needs
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_META_INSTAGRAM_DSA` to be shown. Answered only on `global_marketing_ops`; anyone else,
   * and any failed read, still types the id. REQUIRES campaign-service v1.0.80 DEPLOYED (`list-meta-instagram-accounts`,
   * unflagged upstream). A read only, so flipping it back strands nothing.
   */
  CampaignServiceMetaInstagramAccountList = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_INSTAGRAM_ACCOUNT_LIST',

  /**
   * Open the Meta audience estimate (`POST /api/campaigns/meta/audience-estimate`, 404 while off) and offer it on the
   * Implement tab (#8105). REQUIRES campaign-service v1.0.80 DEPLOYED (`estimate-meta-ads-audience`) with
   * `META_AUDIENCE_ESTIMATE_ENABLED` on; while that is off every estimate is refused with a 400. It reads Meta and saves
   * nothing, so flipping it back strands nothing.
   */
  CampaignServiceMetaAudienceEstimate = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_AUDIENCE_ESTIMATE',

  /**
   * The Meta campaign spend cap, ad set brand safety and Advantage+ creative on the Implement tab (#7418, Meta brief E7
   * and E8), sent as `metaConfig.spendCap`, `brandSafety` and `advantageCreative`, one flag each. The brand-safety flag
   * also opens the block list read (`GET /api/campaigns/meta/publisher-block-lists`).
   *
   * CAPABILITY flags of the Bidding kind: each REQUIRES campaign-service v1.0.69 DEPLOYED with its own
   * `META_SPEND_CAP_ENABLED`, `META_BRAND_SAFETY_ENABLED` or `META_ADVANTAGE_CREATIVE_ENABLED` on, since campaign-service
   * refuses the field (and the block list read) with a 400 otherwise, and is only meaningful while the create cutover
   * is on (`cutoverOwnsCreate`). Off (the default), the control is hidden and the create route refuses the field with a
   * 400, never dropping it. A request field and a read only, so flipping one back strands nothing.
   */
  CampaignServiceMetaSpendCap = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_SPEND_CAP',
  CampaignServiceMetaBrandSafety = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_BRAND_SAFETY',
  CampaignServiceMetaAdvantageCreative = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_ADVANTAGE_CREATIVE',

  /**
   * Meta Advantage+ placements on the Implement tab (#7972), sent as `metaConfig.advantagePlacements`. A capability flag
   * like the three above: REQUIRES campaign-service v1.0.80 DEPLOYED (lfx-v2-campaign-service#1037) with its
   * `META_ADVANTAGE_PLACEMENTS_ENABLED` on. Off (the default), the switch is hidden and the create route refuses the field.
   */
  CampaignServiceMetaAdvantagePlacements = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_ADVANTAGE_PLACEMENTS',

  /**
   * Meta's Advantage campaign budget on the Implement tab (#7973), sent as `metaConfig.campaignBudget`. A capability flag
   * like the ones above: REQUIRES a campaign-service after v1.0.80 DEPLOYED (lfx-v2-campaign-service#1205) with its
   * `META_CAMPAIGN_BUDGET_ENABLED` on. Off (the default), the switch is hidden and the create route refuses the field.
   */
  CampaignServiceMetaCampaignBudget = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_CAMPAIGN_BUDGET',

  /**
   * Meta Advantage+ sales and leads campaigns on the Implement tab (#7974), sent as `metaConfig.advantagePlus`. A capability
   * flag like the ones above: REQUIRES a campaign-service after v1.0.80 DEPLOYED (lfx-v2-campaign-service#1233) with its
   * `META_ADVANTAGE_PLUS_ENABLED` on. A create also needs the campaign budget, Advantage+ placements and audience targeting
   * flags, here and there. Off (the default), the switch is hidden and the create route refuses the field.
   */
  CampaignServiceMetaAdvantagePlus = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_ADVANTAGE_PLUS',

  /**
   * Meta special ad categories on the Implement tab (#7975), sent as `metaConfig.specialAdCategories`. A capability flag like the
   * ones above: REQUIRES campaign-service v1.0.80 or later DEPLOYED (lfx-v2-campaign-service#1029) with its
   * `META_SPECIAL_AD_CATEGORIES_ENABLED` on. Off (the default), the field is hidden and the create route refuses it.
   */
  CampaignServiceMetaSpecialAdCategories = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_SPECIAL_AD_CATEGORIES',

  /**
   * Meta purchase value bidding on the Implement tab (#7976), `metaConfig.valueBidding`, sent as `optimizationGoal` `VALUE` and
   * `minRoas`. A capability flag like the ones above: REQUIRES a campaign-service after v1.0.80 DEPLOYED
   * (lfx-v2-campaign-service#1187) with its `META_VALUE_BIDDING_ENABLED` on, and a Meta ad account with access to value
   * optimization, which nothing here checks. Off (the default), the switch is hidden and the create route refuses the field.
   */
  CampaignServiceMetaValueBidding = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_VALUE_BIDDING',

  /**
   * Offer a Meta custom conversion on the Implement tab (#7979), `metaConfig.customConversionId`, and open the read its picker
   * lists (`GET /api/campaigns/meta/custom-conversions`, #7978). A capability flag like the ones above: REQUIRES campaign-service v1.0.80 or later DEPLOYED
   * (lfx-v2-campaign-service#1138, #1139) with its `META_CUSTOM_CONVERSION_ENABLED` on. Off (the default), the picker
   * is hidden, the read answers 404 and the create route refuses the field.
   */
  CampaignServiceMetaCustomConversion = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_CUSTOM_CONVERSION',

  /**
   * Offer Meta dynamic creative on the Implement tab (#7980): one ad that Meta mixes from the variants, sent as
   * `metaConfig.dynamicCreative`. A capability flag like the ones above: REQUIRES campaign-service v1.0.80 or later DEPLOYED
   * (lfx-v2-campaign-service#1154) with its `META_DYNAMIC_CREATIVE_ENABLED` on. Off (the default), the switch is hidden and the
   * create route refuses the field.
   */
  CampaignServiceMetaDynamicCreative = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_DYNAMIC_CREATIVE',

  /**
   * Offer promoting an existing Facebook Page post on the Implement tab (#7981), sent as `metaConfig.format: "boost"` with
   * `boostPost`. A capability flag like the ones above: REQUIRES campaign-service v1.0.80 or later DEPLOYED
   * (lfx-v2-campaign-service#1136) with its `META_BOOST_POST_ENABLED` on. Off (the default), the field is hidden and the create
   * route refuses it.
   */
  CampaignServiceMetaBoostPost = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_BOOST_POST',

  /**
   * Offer promoting an existing Instagram post on the Implement tab (#7988), sent as `metaConfig.format: "boost"` with
   * `boostInstagramMedia`, to a caller with `global_marketing_ops`. A capability flag like the ones above: REQUIRES a
   * campaign-service release after v1.0.80 DEPLOYED (lfx-v2-campaign-service#1202) with its `META_BOOST_INSTAGRAM_ENABLED` on, and
   * `CampaignServiceMetaInstagramDsa` on here, which shows the account ID it needs. It does not need `CampaignServiceMetaBoostPost`.
   * Off (the default), the field is hidden and the create route refuses it.
   */
  CampaignServiceMetaBoostInstagram = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_BOOST_INSTAGRAM',

  /**
   * Offer Meta ads whose button opens a Messenger or Instagram chat on the Implement tab (#7982), `metaConfig.messageApp`. A
   * capability flag like the ones above: REQUIRES a campaign-service release after v1.0.80 DEPLOYED (lfx-v2-campaign-service#1228)
   * with its `META_MESSAGE_ADS_ENABLED` on. The Instagram choice also needs `CampaignServiceMetaInstagramDsa` on, which shows the
   * account ID it requires; without it only Messenger can be created. Off (the default), the list is hidden and the create route
   * refuses the field.
   */
  CampaignServiceMetaMessageAds = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_MESSAGE_ADS',

  /**
   * Offer Meta ads whose button calls a phone number on the Implement tab (#7984), `metaConfig.callPhoneNumber`. A capability
   * flag like the ones above: REQUIRES a campaign-service release after v1.0.80 DEPLOYED (lfx-v2-campaign-service#1226) with its
   * `META_CALL_ADS_ENABLED` on, and `CampaignServiceMetaLeadForms` on here, since the Leads objective it needs is offered only
   * to a caller who may send a lead form; anyone else is not offered the field. Off (the default), the field is hidden and the create route refuses it.
   */
  CampaignServiceMetaCallAds = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_CALL_ADS',

  /**
   * Offer a partner named on Meta ads on the Implement tab (#7985), `metaConfig.partnerPageId` and `partnerInstagramUserId`, to a
   * caller with `global_marketing_ops`. A capability flag like the ones above: REQUIRES a campaign-service release after v1.0.80
   * DEPLOYED (lfx-v2-campaign-service#1224) with its `META_PARTNERSHIP_ADS_ENABLED` on. Off (the default), the fields are hidden
   * and the create route refuses them.
   */
  CampaignServiceMetaPartnerAds = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_PARTNER_ADS',

  /**
   * Offer a cost per result goal on the Implement tab (#7989), `metaConfig.costCap`. A capability flag like the ones above: REQUIRES
   * campaign-service v1.0.80 or later DEPLOYED (lfx-v2-campaign-service#1038) with its `META_COST_CAP_ENABLED` on. Off (the
   * default), the field is hidden and the create route refuses it.
   */
  CampaignServiceMetaCostCap = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_COST_CAP',

  /**
   * Offer more placements on the Implement tab (#7990), `metaConfig.morePlacements`, sent inside `placements`. A capability flag like
   * the ones above: REQUIRES campaign-service v1.0.80 or later DEPLOYED (lfx-v2-campaign-service#1145) with its
   * `META_MORE_PLACEMENTS_ENABLED` on. Off (the default), the list is hidden and the create route refuses the field.
   */
  CampaignServiceMetaMorePlacements = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_MORE_PLACEMENTS',

  /**
   * Offer a separate Stories image on the Implement tab (#7991), `metaConfig.storyImageUrl` or
   * `storyImageAssetId` (#7992, with `CampaignServiceMetaAssets` on too), sent on the variants. A capability flag like
   * the ones above: REQUIRES campaign-service v1.0.80 or later DEPLOYED (lfx-v2-campaign-service#1167) with its
   * `META_STORY_IMAGE_ENABLED` on. Off (the default), the field is hidden and the create route refuses it.
   */
  CampaignServiceMetaStoryImage = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_STORY_IMAGE',

  /**
   * Offer several ad sets in one Meta campaign on the Implement tab (#7998), `metaConfig.adSets` (#7996). A capability flag like the ones above: REQUIRES
   * campaign-service v1.0.80 or later DEPLOYED (lfx-v2-campaign-service#1161) with its `META_AD_SETS_ENABLED` on. Off (the
   * default), the split is hidden and the create route refuses the field.
   */
  CampaignServiceMetaAdSets = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_AD_SETS',

  /**
   * Meta detailed targeting (#5904 row 4): accept `metaConfig.targeting.interests`, `behaviors` with
   * `workPositions`, and `locales` on create, one flag each. The targeting search
   * (`GET /api/campaigns/meta/targeting-search`) answers each kind only while that kind's flag is on:
   * `type=interest` on the interest flag, `type=behavior` and `type=work_position` on the behavior flag, and
   * `type=locale` on the locale flag (campaign-service v1.0.44, #671).
   *
   * CAPABILITY flags of the Bidding kind: each REQUIRES campaign-service v1.0.37 DEPLOYED with its own
   * `META_INTEREST_TARGETING_ENABLED`, `META_BEHAVIOR_TARGETING_ENABLED` or `META_LOCALE_TARGETING_ENABLED` on
   * (and `META_TARGETING_SEARCH_ENABLED` for the search), since campaign-service refuses the field or the read
   * with a 400 otherwise, and is only meaningful while the create cutover is on (`cutoverOwnsCreate`). Off (the
   * default), the create route refuses the field with a 400, never dropping it, and the search answers 404. A
   * request field and a read only, so flipping one back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceMetaInterestTargeting = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_INTEREST_TARGETING',
  CampaignServiceMetaBehaviorTargeting = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_BEHAVIOR_TARGETING',
  CampaignServiceMetaLocaleTargeting = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_LOCALE_TARGETING',

  /**
   * Meta device and operating-system targeting (#5904 row 6): accept `metaConfig.targeting.devicePlatforms` and
   * `metaConfig.targeting.userOs` on create, one flag each.
   *
   * CAPABILITY flags of the Bidding kind: each REQUIRES campaign-service v1.0.37 DEPLOYED with its own
   * `META_DEVICE_TARGETING_ENABLED` or `META_OS_TARGETING_ENABLED` on, since campaign-service refuses the field with a
   * 400 otherwise, and is only meaningful while the create cutover is on (`cutoverOwnsCreate`). Off (the default), the
   * create route refuses the field with a 400, never dropping it. A request field only, so flipping one back strands
   * nothing. Same accepted values as the flags above.
   */
  CampaignServiceMetaDeviceTargeting = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_DEVICE_TARGETING',
  CampaignServiceMetaOsTargeting = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_OS_TARGETING',

  /**
   * Meta region and city targeting (#5904 row 6): accept `metaConfig.targeting.regions` and `cities` on create, and
   * answer the targeting search's `type=location`.
   *
   * CAPABILITY flag of the Bidding kind: REQUIRES campaign-service v1.0.44 DEPLOYED with `META_REGION_TARGETING_ENABLED`
   * (and `META_TARGETING_SEARCH_ENABLED` for the search) on (linuxfoundation/lfx-v2-campaign-service#671), since
   * campaign-service refuses the field or the read with a 400 otherwise, and is only meaningful while the create
   * cutover is on (`cutoverOwnsCreate`). Off (the default), the create route refuses either list with a 400, never
   * dropping it, and the search answers 404 for locations. A request field and a read only, so flipping it back
   * strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceMetaRegionTargeting = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_REGION_TARGETING',

  /**
   * Meta delivery options (#5904 row 5): accept `metaConfig.adSchedule` (a lifetime-budget ad set's hours) and
   * `metaConfig.frequencyCap` (an awareness ad set's impressions per person), one flag each.
   *
   * CAPABILITY flags of the Bidding kind: each REQUIRES campaign-service v1.0.37 DEPLOYED with its own
   * `META_AD_SCHEDULE_ENABLED` or `META_FREQUENCY_CAP_ENABLED` on, since campaign-service refuses the field with a
   * 400 otherwise, and is only meaningful while the create cutover is on (`cutoverOwnsCreate`). Off (the default),
   * the create route refuses the field with a 400, never dropping it. A request field only, so flipping one back
   * strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceMetaAdSchedule = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_AD_SCHEDULE',
  CampaignServiceMetaFrequencyCap = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_FREQUENCY_CAP',

  /**
   * Meta carousel ads (#6331): accept `metaConfig.format: 'carousel'` on create, ONE ad whose 2 to 10 cards are the
   * variants, each an image (or a video with `CampaignServiceMetaCarouselVideo`), with variant 1's primary text as its one message, and with a lead form only where
   * `CampaignServiceMetaLeadFormMedia` is on.
   *
   * CAPABILITY flag of the Bidding kind: REQUIRES campaign-service v1.0.44 DEPLOYED with `META_CAROUSEL_ENABLED` on
   * (linuxfoundation/lfx-v2-campaign-service#550 gap 10, #653), since campaign-service refuses any format but single with a
   * 400 otherwise, and is only meaningful while the create cutover is on (`cutoverOwnsCreate`). Rollout order: set
   * campaign-service's flag and pass its live probe, THEN this. Off (the default), the create route refuses any format
   * but single with a 400, never dropping it, since dropping it would create one ad per card. A request field only, so
   * flipping it back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceMetaCarousel = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_CAROUSEL',

  /**
   * Let a card of a Meta carousel open a page of its own (#8100): `metaConfig.variants[].linkUrl`. A capability flag that only
   * counts together with `CampaignServiceMetaCarousel`: REQUIRES campaign-service v1.0.80 or later DEPLOYED
   * (lfx-v2-campaign-service#1032) with its `META_CAROUSEL_CARD_LINKS_ENABLED` on. Off (the default), the editor offers no link
   * and the create route refuses one.
   */
  CampaignServiceMetaCarouselCardLinks = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_CAROUSEL_CARD_LINKS',

  /**
   * Let a card of a Meta carousel play a stored video (#8101): `videoAssetId` on a variant of `metaConfig.format` `carousel`. A
   * capability flag that only counts together with `CampaignServiceMetaCarousel` and `CampaignServiceMetaVideo`: REQUIRES
   * campaign-service v1.0.80 or later DEPLOYED (lfx-v2-campaign-service#1144) with its `META_CAROUSEL_VIDEO_ENABLED` on. A card's
   * own thumbnail needs `CampaignServiceMetaVideoThumbnail` too. Off (the default), the editor offers no video and the create
   * route refuses one.
   */
  CampaignServiceMetaCarouselVideo = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_CAROUSEL_VIDEO',

  /**
   * Let a Meta campaign with a lead form run video ads, or a carousel of image cards (#8102). A capability flag that only counts
   * together with `CampaignServiceMetaLeadForms`, and with `CampaignServiceMetaVideo` or `CampaignServiceMetaCarousel` for the
   * format itself: REQUIRES campaign-service v1.0.80 or later DEPLOYED (lfx-v2-campaign-service#1166) with its
   * `META_LEAD_FORM_MEDIA_ENABLED` on. Off (the default), the form and the create route refuse both with a lead form.
   */
  CampaignServiceMetaLeadFormMedia = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_LEAD_FORM_MEDIA',

  /**
   * Meta video ads (#6332): a create's `metaConfig.variants[].videoAssetId` (a stored video/mp4), and the creative-asset
   * upload takes an MP4 for it.
   *
   * CAPABILITY flag of the Bidding kind: REQUIRES campaign-service v1.0.38 or later (#653; staging and prod run
   * v1.0.44) DEPLOYED with `META_VIDEO_ENABLED` on (linuxfoundation/lfx-v2-campaign-service#550 gap 9), since campaign-service refuses the field with a 400
   * otherwise. The video is a stored asset whose bytes campaign-service uploads to the ad account, so it is only
   * meaningful together with `CampaignServiceMetaAssets` on the campaign-service create path; `canSetMetaVideo` needs all
   * three. Off (the default), the create route refuses the field, never drops it, and a create that does not select Meta
   * never forwards it. On, it refuses what campaign-service would: an id that is not a UUID, a video beside `imageUrl` on
   * its variant, or beside `imageAssetId` without `CampaignServiceMetaVideoThumbnail`, and a video on a create with a
   * `leadFormId` without `CampaignServiceMetaLeadFormMedia`. campaign-service waits at most 60 s for
   * Meta to process the video during the create (`defaultVideoReadyWait`), so pass its paused staging probe with a 20 to
   * 30 MiB MP4 first. A request field only, so flipping it back strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceMetaVideo = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_VIDEO',

  /**
   * Let a Meta video ad carry a stored image as its thumbnail (#8099): `metaConfig.variants[].imageAssetId` beside `videoAssetId`.
   * A capability flag that only counts together with `CampaignServiceMetaVideo`: REQUIRES campaign-service v1.0.80 or later DEPLOYED
   * (lfx-v2-campaign-service#1031) with its `META_VIDEO_THUMBNAIL_ENABLED` on. Off (the default), the form offers no thumbnail and
   * the create route refuses one.
   */
  CampaignServiceMetaVideoThumbnail = 'LFX_CUTOVER_CAMPAIGN_SERVICE_META_VIDEO_THUMBNAIL',

  /**
   * Offers an image UPLOAD in the Microsoft section of the create flow, sent as
   * `microsoftConfig.imageAssetId`.
   *
   * A CAPABILITY flag of the Meta kind: no URL signing is involved, because Microsoft's dispatch path
   * reads the stored bytes, uploads them to the ad account's media library and attaches them to the
   * campaign as an image ad extension (`internal/dispatch/microsoft_creative.go`,
   * `resolveMicrosoftImage`). What it says is that the DEPLOYED campaign-service resolves Microsoft
   * asset ids, which every release from v1.0.21 does. Its own flag so Microsoft uploads can be
   * switched off without touching the other platforms'.
   *
   * Only meaningful while the create cutover is on (`cutoverOwnsCreate`): the legacy creator reads
   * no `imageAssetId`, so the capability the client sees
   * (`CampaignListResult.microsoftAssetUploadEnabled`) needs both. With it off the Microsoft upload
   * control is hidden and the create route refuses a request carrying `microsoftConfig.imageAssetId`
   * rather than dropping it; the upload route still admits an upload on any sibling flag's
   * authority. ON in the chart; same accepted values as the flags above.
   */
  CampaignServiceMicrosoftAssets = 'LFX_CUTOVER_CAMPAIGN_SERVICE_MICROSOFT_ASSETS',

  /**
   * Serve `PATCH /api/campaigns/:campaignId/status` from lfx-v2-campaign-service instead of the
   * per-platform SDK calls in `campaign-proxy.service.ts`. OFF keeps the current behaviour
   * byte-for-byte.
   *
   * This flag buys REACH, not just a different backend. The legacy path is a `switch` over
   * `meta-ads` and `reddit-ads` whose `default` arm throws, so pause is unavailable for every
   * other platform no matter what the allowlist says. Turning this on is what makes Google Ads
   * and LinkedIn pausable at all — and pause is the primary cost-control lever on a mis-targeted
   * campaign.
   *
   * REACHES THE UI as of LFXV2-3224. This previously said the flag exposed the server path only,
   * because no component could call `CampaignService.updateCampaignStatus` without a campaign
   * UUID, brief id and ETag. The Optimize tab now obtains all three from `listBriefCampaigns` and
   * renders a per-row Pause/Resume control (`optimization-tab.component.ts`), so turning this on
   * is user-visible: it is what makes those buttons live rather than `Unavailable`. The flag is
   * read into `statusToggleEnabled` on the list response and gates the control itself, so a
   * flag-off deployment renders the rows with a stated reason instead of a doomed button.
   * Said here as well as in the chart because this doc is what a reader reaches from the code.
   *
   * Two SETS live here and conflating them invites deleting a guard that is doing its job:
   * campaign-service implements a toggle dispatcher for every paid platform upstream, but what
   * this flag exposes is the shared `TOGGLEABLE_CAMPAIGN_PLATFORMS` (create-enabled plus
   * adoptable platforms) — a platform can be dispatchable upstream and not reachable here.
   * Deliberately not stated as a count: the roster changes as platforms are enabled or become
   * adoptable, and a number here goes stale silently. See `CAMPAIGN_SERVICE_STATUS_PLATFORMS`
   * for why the narrowing is deliberate.
   *
   * MISROUTING IS IMPOSSIBLE HERE, unlike `CampaignServiceJobs`, and the reason is worth stating
   * because that flag's hazard looks identical. Routing depends on the campaign id's SHAPE as
   * well as the flag, and the two id spaces are disjoint: campaign-service keys campaigns by
   * UUID, while the legacy path's ids are the ad platform's own numeric ids (`NUMERIC_ID_RE`).
   * A numeric id therefore cannot address a campaign-service row, and a UUID cannot address a
   * platform one — so no request can be claimed by BOTH paths, which is the condition this
   * file's header names as requiring a no-overlap rollout. A flag-off pod receiving a UUID
   * refuses with a clear error instead of dispatching to the wrong backend; it does not answer
   * a confident falsehood the way an off-pod job poll did.
   *
   * That is NARROWER than "an overlapping rollout is safe", which an earlier revision of this
   * comment claimed. A refusal is well-formed and still a failure: the pod returns 400 from
   * `campaign.controller.ts`, and pause is the primary cost-control lever on a spending
   * campaign. So this flag must not share a rollout with `CampaignServiceCreate`.
   *
   * The dependency that makes the ordering free: a campaign only has a UUID if it was created
   * through campaign-service, so this flag is INERT until `CampaignServiceCreate` has produced
   * rows. Enabling it first therefore changes nothing observable, which is exactly why it ships
   * first — and why the reverse order is the one that costs.
   *
   * IT DOES NOT COME BACK OFF. Once UUID campaigns exist the inertness above is spent: a UUID is
   * permanent, and `campaign.controller.ts` refuses a pause for any UUID while this flag is off.
   * Disabling CREATE stops NEW campaign-service campaigns but does nothing about the existing
   * ones, so unlike `CampaignServiceJobs` there is no drain condition to wait out — turning this
   * off removes the primary cost-control lever from campaigns that may still be spending.
   */
  CampaignServiceStatusToggle = 'LFX_CUTOVER_CAMPAIGN_SERVICE_STATUS_TOGGLE',

  /**
   * Gates the Google Ads keyword and audience READS (`getKeywords`, `getAudience` in
   * `campaign.controller.ts`) on campaign-service instead of this BFF's own Google Ads calls.
   *
   * Unlike every other cutover flag, this one changes the NUMBERS rather than only the backend.
   * The legacy queries in `campaign-metrics.service.ts` carry no campaign filter at all, so they
   * report the whole shared Google Ads customer — every foundation's keywords and demographics,
   * to whichever project happens to be on screen. Campaign-service scopes the identical reads to
   * the project's own campaigns (`campaignScopePredicate`). Turning this on therefore makes the
   * tables SMALLER, and that is the fix, not a regression: the larger figures were other
   * foundations' spend. Say so when enabling it, because a reader who is not told will file the
   * drop as a bug.
   *
   * The legacy arm is ROOT-only (writer or `global_marketing_ops`, lfx-self-serve-ops#54),
   * independently of the monitor cutover. Non-root callers receive the shared-account restriction
   * instead of keywords or demographics; enabling this flag retains their project-scoped reads.
   *
   * A project with no campaign-service campaigns reads EMPTY rather than falling back, and that
   * is deliberate. The fallback would be the account-wide read, which is the cross-tenant leak
   * this flag exists to close — so an empty table is the honest answer for a project whose
   * campaigns were never created through campaign-service.
   *
   * NOTHING IS STRANDED BY TURNING THIS OFF. Both routes are reads with no persisted state and
   * no UUID-shaped id space, so flipping back strands no work — the opposite of
   * `CampaignServiceStatusToggle`, where only one backend can address the id space.
   *
   * That is not the same as "off works". Where the `GADS_*` variables were deactivated, the
   * legacy arm calls `getGadsClient()`, which throws before any read. In those environments
   * flipping back does not restore the previous behaviour; it breaks the keywords and audience
   * reads outright.
   *
   * This is a property of the GADS_* credentials, not of this flag — every legacy path that
   * reaches `getGadsClient()` shares it. Do not read any flag's note as a promise that the
   * others roll back cleanly; check the mechanism each one names.
   *
   * Does NOT gate `executeKeywordActions`. That route MUTATES live keywords, so it has its own
   * flag — `CampaignServiceKeywordActions`, defined just below — because a write needs a
   * rollback story a read does not. The two are independent: enabling this one leaves keyword
   * actions wherever their own flag puts them.
   */
  CampaignServiceInsights = 'LFX_CUTOVER_CAMPAIGN_SERVICE_INSIGHTS',

  /**
   * Routes keyword pause/remove through campaign-service instead of this BFF's own Google Ads
   * mutate calls.
   *
   * SEPARATE from `CampaignServiceInsights`, which covers the two keyword/audience READS, and
   * the split is deliberate: this one MUTATES live paid campaigns, so it needs a rollback story
   * a read does not. Flipping the reads back STRANDS nothing -- they persist no state, so there
   * is nothing left behind either way (whether the legacy read still functions is a separate
   * question, answered on `CampaignServiceInsights` itself). A REMOVE cannot be undone: Google
   * cannot re-enable a removed criterion, only create a new one with a new id.
   *
   * THE GRANULARITY OF FAILURE CHANGES. The legacy path issues one Google call per keyword, so
   * each succeeds or fails alone. campaign-service takes one atomic batch per campaign, so a
   * request spanning several campaigns becomes atomic PER CAMPAIGN and not overall: one
   * campaign's keywords can pause while another's do not. The response still reports every
   * keyword individually, and a campaign-level failure marks all of that campaign's keywords
   * failed rather than leaving anyone to guess which half applied.
   *
   * The fan-out lives in the BFF because `api-catalog.md` rule 5 forbids a bulk cross-campaign
   * mutation endpoint upstream — each call the BFF makes is one permission-evaluated target.
   *
   * The legacy path is ALREADY BROKEN in every environment where the `GADS_*` variables were
   * deactivated: `getGadsClient()` throws before any mutate is attempted. So "off" is not a
   * working fallback here — it is the state in which keyword actions do not work at all. Nor is
   * it one for the INSIGHTS reads, whose legacy arm calls the same `getGadsClient()`; the
   * difference is when the breakage SURFACES: a read fails as soon as the tab is opened, while a
   * write fails only once an operator attempts an action -- at which point it is announced, not
   * silent (`announceKeywordOutcome` on both error arms). Same accepted values as the flags above.
   */
  CampaignServiceKeywordActions = 'LFX_CUTOVER_CAMPAIGN_SERVICE_KEYWORD_ACTIONS',

  /**
   * The Google negatives editor on Optimize (G29, #7573): `GET /api/campaigns/:campaignId/google-negatives`,
   * `POST /api/campaigns/:campaignId/google-negatives/removals` and `POST /api/campaigns/:campaignId/google-negatives/shared-lists`,
   * proxied to campaign-service's `get-google-campaign-negatives`, `remove-google-negative-keywords` and
   * `change-google-shared-negative-lists` (linuxfoundation/lfx-v2-campaign-service#961), and the **Negatives** control on
   * Google Search rows of the Optimize tab: remove a negative keyword, detach an attached shared negative keyword list,
   * attach another.
   *
   * REQUIRES a campaign-service release carrying #961 DEPLOYED with `GOOGLE_ADS_NEGATIVE_KEYWORD_REMOVE_ENABLED` on, since
   * campaign-service answers both writes with a 400 otherwise (the read is not gated upstream). Attaching or detaching a
   * shared list also needs global_marketing_ops upstream (403 otherwise). Off (the default), the routes answer 404 and the
   * control is hidden. A write lever only, so turning it off strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceGoogleNegativeKeywordRemove = 'LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_NEGATIVE_KEYWORD_REMOVE',

  /**
   * Serves the Optimize-tab read not yet verified against a published campaign-service endpoint:
   * `GET /api/campaigns/linkedin/campaign-ref`. OFF answers 404, as if the route did not exist, so no
   * deployment calls an upstream route that campaign-service does not serve. LinkedIn's campaign-ref
   * was published after it was gated here and its wire type is still to be re-checked before the
   * flag is turned on.
   *
   * Not a cutover flag: there is no legacy arm. It gates ONLY this route. The other
   * campaign-service-only Optimize routes (Meta/X/Microsoft/LinkedIn/Reddit audience,
   * Meta/Reddit/X/Microsoft campaign-ref, the Reddit keyword read, campaign settings, Meta ad sets, keyword
   * targeting, adopt) are ungated, following the precedent of the Microsoft keyword read and the
   * budget/bid levers: their upstream endpoints exist, and campaign-service answers 400 itself where
   * a platform's metrics are switched off.
   *
   * Turn it on only once campaign-service serves it in the target environment. Turning it back off
   * strands nothing: it is a read. Same accepted values as the flags above.
   */
  CampaignServiceOptimizeReads = 'LFX_CAMPAIGN_SERVICE_OPTIMIZE_READS',

  /**
   * Routes the HubSpot campaign UTM lookup and create through campaign-service instead of this
   * BFF's own HubSpot calls.
   *
   * FOUR BEHAVIOURS CHANGE ON BOTH PATHS, INCLUDING WITH THIS FLAG OFF. This flag switches the
   * BACKEND; it does not gate either of them.
   *
   * 1. The legacy path fabricated a utm token (`id-name`) whenever HubSpot had none, so a
   *    campaign with no configured token still appeared tokenised — and links tagged with that
   *    invented value attribute traffic to a campaign HubSpot cannot report on. BOTH paths now
   *    report a missing token as missing, which the UI already models (`hs_utm` is
   *    `string | null`). Expect fewer apparent tokens, and expect that to be the correct answer.
   *    Deliberately not gated: holding it behind a default-off flag keeps a known-wrong value
   *    in production.
   * 2. The legacy search limit rose from 10 to HubSpot's per-request maximum, and both paths
   *    report whether a match may be hidden. The two go together — that signal is what
   *    suppresses the create offer, and at a limit of 10 nearly every search on a busy portal
   *    would report inconclusive, leaving an operator unable to create anything.
   * 3. Neither path auto-applies a token when the top two candidates SCORE THE SAME. This became
   *    reachable in this PR: the shared scorer now compares normalised names, so campaigns
   *    differing only by case or whitespace tie where one previously won outright, and `sort` is
   *    stable — so the winner would have been whichever row HubSpot returned first. Also not
   *    gated, and for the same reason as (1): a default-off flag would leave a coin-flip
   *    deciding which campaign's UTM goes into an event's links.
   * 4. Neither path auto-applies a LONE WEAK match any more. A single candidate sharing one
   *    long word with the event name used to win by default; an exact NORMALISED name match is
   *    now required before either path reports `found`. Ungated for the same reason as (1) and
   *    (3): auto-applying a weak match writes the wrong campaign's UTM into an event's links,
   *    and holding the correction behind a default-off flag keeps the wrong answer shipping.
   *
   * The create path writes into a PORTAL-WIDE namespace — visible to everyone working in the
   * HubSpot account the project is connected to, which is not necessarily the LF's own, since
   * connections are per project with their own token and portal_id — and performs no duplicate
   * check, which is why the UI warns before offering it.
   *
   * NOT SAFE TO TURN OFF, which an earlier version of this line got backwards. "Off" selects the
   * legacy backend, and that path calls `hsHeaders()` — which throws whenever
   * `HUBSPOT_ACCESS_TOKEN` is absent, and it is absent by design, since the credential moved into
   * campaign-service's encrypted connection store. Flipping this off therefore does not roll back
   * to working behaviour: it breaks BOTH UTM routes outright. An operator reaching for it during
   * an incident would disable the lookup and the create rather than restore them (Copilot).
   *
   * It is also not a full rollback even where the legacy path can run: flipping back restores the
   * previous BACKEND, not the previous BEHAVIOUR. Fabricated tokens, the old search limit, the
   * tie refusal and the weak-match refusal all changed on both paths and are ungated.
   */
  CampaignServiceHubSpotUtm = 'LFX_CUTOVER_CAMPAIGN_SERVICE_HUBSPOT_UTM',

  /**
   * Serves the account monitors from campaign-service's `account-monitor` endpoints (#2519):
   * `/api/campaigns/linkedin/monitor`, `/meta/monitor` and `/reddit/monitor` switch backend, and the campaign-service-only
   * `/microsoft/monitor`, `/twitter/monitor` and `/hubspot/monitor` answer at all (a 404 while OFF —
   * they have no legacy path to fall back to). Google (`/monitor`) switches backend too: on, it reads
   * the project's own Google Ads connection's account through campaign-service (#4526).
   * `/google/accounts` — campaign-service account discovery for that connection, listed on the
   * Monitor tab's Google panel — is campaign-service-only, and root-only.
   *
   * THE FLAG DOES NOT ISOLATE SHARED ACCOUNTS. Meta, Reddit and X run ONE ad account shared by every
   * foundation. The legacy arm returns every foundation's campaigns; campaign-service now returns only
   * the campaigns recorded for the project, but this app does not rely on that for these. Those monitors (`/meta/monitor`, `/reddit/monitor`,
   * `/twitter/monitor`) are therefore root-only whatever this flag says — a ROOT writer or ROOT
   * `global_marketing_ops` holder; everyone else gets a 403 `MONITOR_SHARED_ACCOUNT_RESTRICTED` before
   * any upstream call (lfx-self-serve-ops#54). Google Ads' account is shared too, but campaign-service's
   * Google monitor returns only the campaigns recorded for the project, so only its legacy (flag OFF)
   * account-wide arm is root-only; on, it answers the project's `campaign_manager` holders (#4837).
   * LinkedIn runs one account per foundation, so its campaign-service arm is project-isolated: its
   * legacy (flag OFF) arm reads LF's shared allowlist account and is root-only too. Microsoft and
   * HubSpot are not gated.
   *
   * IT CHANGES WHOSE CREDENTIAL READS THE ACCOUNT. The legacy LinkedIn/Meta/Reddit paths read the LF ad
   * account with this app's own environment credentials. Campaign-service resolves the project's
   * own connection, and refuses an account that connection is not bound to. So on, the Monitor tab's
   * account pickers are filled from those connections (`/api/campaigns/monitor/connections`) instead
   * of the configured allowlists, and the monitor routes check the account id's SHAPE rather than
   * allowlist membership. A project with no connection of its own for a platform, or whose connection
   * has no account bound, reads LinkedIn, Reddit and Meta through campaign-service's LF system-account
   * fallback, scoped to its recorded campaigns (from campaign-service 1.0.37, #5889); on Microsoft
   * and X, which have no such fallback, it sees that stated in the panel rather than an error.
   *
   * IT ALSO CHANGES THE NUMBERS, deliberately: campaign-service fixed the rule-engine bugs the
   * legacy LinkedIn and Reddit paths still have (#3018-#3022): MED items now sort between HIGH
   * and LOW on LinkedIn (#3018), and Reddit totals become the sum
   * of the rows, Reddit conversions become "not measured" instead of a fabricated 0 (still rendered
   * as 0 — see `conversionsMeasured`), and the always-firing "not converting" item disappears.
   * LinkedIn loses its creative breakdown and the "no ad creatives" item: campaign-service does not
   * read LinkedIn creative analytics.
   *
   * A MIXED ROLLOUT IS SAFE. The flag is read per pod, and the tab's account picker
   * (`/monitor/connections`) and its monitor read are separate, load-balanced requests, so during a
   * rolling change the read can land on a pod whose flag differs from the one that chose the account.
   * A read whose account came from the connection path carries `accountSource=connection`; a pod
   * with the flag OFF refuses it with a 409 `MONITOR_CUTOVER_MISMATCH` ("The monitor is switching
   * data sources; refresh in a moment.") instead of serving it from the legacy path — which would
   * show LinkedIn's default account under the picked one's name, or refuse Reddit's or Meta's — and
   * the tab's Retry re-checks the data source. An unmarked (legacy-picker) read reaching a pod with
   * the flag ON is served as before; allowlist ids pass the shape check.
   *
   * Reads only, no persisted state and no id space of their own, so flipping it back strands
   * nothing. Same accepted values as the flags above.
   */
  CampaignServiceMonitor = 'LFX_CUTOVER_CAMPAIGN_SERVICE_MONITOR',

  /**
   * Asks campaign-service's account monitors for EVERY campaign on the shared ad account (#6209), not only
   * the ones recorded for the project, with each row saying which project recorded it or that it was
   * created outside LFX (linuxfoundation/lfx-v2-campaign-service#672, `scope=account`). Google Ads,
   * LinkedIn, Meta, Reddit, X and Microsoft (whose monitor reads account-wide anyway until campaign-service#755 adds
   * `scope`). Only meaningful with `LFX_CUTOVER_CAMPAIGN_SERVICE_MONITOR` on, since only that arm reads campaign-service.
   *
   * Sent for every campaign manager whose request opts in (`accountWide=true`, from the Monitor and Optimize tabs):
   * campaign-service admits it on `campaign_manager` since #749 (#7076). Turn it on only once campaign-service has ACCOUNT_MONITOR_ACCOUNT_SCOPE_ENABLED
   * on in the same environment: until then campaign-service answers `scope=account` with a 400 and the
   * panel shows an error. Both are on in staging and prod since the 10–11 Dec decision (#7076). A read, so turning
   * it back off strands nothing. Same accepted values as the flags above.
   */
  CampaignServiceMonitorAccountScope = 'LFX_CUTOVER_CAMPAIGN_SERVICE_MONITOR_ACCOUNT_SCOPE',

  /**
   * Gates `committee.service.ts`'s `updateCommittee` (the `chat_webhook_url` write) and
   * `weekly-brief.service.ts`'s `shareToSlack` (the Slack send) server-side. `WG_WEEKLY_BRIEF_SLACK_FLAG`
   * (`wg-weekly-brief-slack`, an OpenFeature/GrowthBook flag) only gates the Angular UI — the
   * OpenFeature Web SDK it's evaluated through doesn't run server-side, so without this, a direct
   * API caller with ordinary project-writer access could configure or use Slack sharing while the
   * UI still hides it. OFF by default, same as the UI flag, so both must be turned on for the
   * feature to actually be reachable.
   *
   * DO NOT ENABLE until lfx-v2-committee-service escapes Slack mrkdwn control characters
   * (`&`, `<`, `>`) in `brief_text` before sending — as of this writing (LFXV2-3080's
   * backend-send-ownership migration) it does not: `internal/infrastructure/slack/webhook_sender.go`
   * posts `brief.BriefText` to Slack verbatim. This BFF used to escape it before every send
   * (`escapeSlackMrkdwn`, removed when the send moved server-side) specifically because
   * AI-generated brief text is sourced from meeting/document titles — content editable by a
   * broader set of users than project writers — so an unescaped `<!channel>`/`<!here>` would page
   * the entire channel, and `<https://evil.example|label>` would render as a deceptive hyperlink.
   * That mitigation has no server-side equivalent today. File/track the upstream fix before
   * flipping this on in any environment that isn't fully trusted content end-to-end.
   */
  WeeklyBriefSlack = 'LFX_WEEKLY_BRIEF_SLACK_ENABLED',

  /**
   * Gates FGA-based (`marketing_auditor` / `campaign_manager`) authorization on the marketing
   * analytics routes (`analytics.route.ts`) and campaigns routes (`campaigns.route.ts`).
   * OFF establishes an `executive_director`-only baseline: analytics routes that were already
   * gated by LFXV2-3294 preserve their prior behavior exactly, while campaigns routes that
   * previously had no authorization middleware are intentionally tightened to ED-only. Every
   * non-ED request is denied when the flag is off, but this is not a no-op rollback for
   * campaigns — it is a new, stricter default. Operators should expect this tightening.
   *
   * Deliberately independent from any client-side OpenFeature flag: the Web SDK never runs
   * server-side, so without this, a direct API caller with a `marketing_auditor` or
   * `campaign_manager` FGA relation could not reach these routes even after the UI flag turns
   * on the corresponding client guards. Both must be enabled for the feature to actually work.
   *
   * OFF by default per the LFXV2-2231 gap-analysis design requirement: the reverted PR #1112
   * caused a total lockout for all users when its UI guards shipped without a kill switch. This
   * flag exists so a bad rollout can be reverted with an env var, not a revert PR.
   */
  MarketingOpsFga = 'LFX_MARKETING_OPS_FGA_ENABLED',

  /**
   * Mint the EasyCLA corporate-signing `return_url` as `/org/{orgUid}/easycla/{claGroupId}?signed=1`
   * (`orgEasyclaReturnPath`, spec 050 address scheme, lfx-self-serve#2743) instead of the leftover
   * `/org/easycla/{claGroupId}?org={orgUid}&signed=1` (`legacyOrgEasyclaReturnPath`).
   *
   * OFF by default, and the overlap hazard is the whole reason it exists: a `return_url` is fixed
   * when the DocuSign session opens and is served by *whichever* replica takes the return, minutes
   * or days later. During a rolling deploy, or after a rollback, that can be a release that only
   * routes the leftover shape — a new-shape return there is an in-shell not-found. So the release
   * carrying the twin `/org/:orgSegment/easycla` route ships with this OFF, and the flag flips (a
   * chart values change, dev first) once that release is the rollback floor. Every release reads
   * the leftover shape, which is what makes OFF safe in any overlap.
   *
   * The leftover mount and its `?org=` reader are removed (#2743 item 4) one release after this
   * has been ON for a full signing-session lifetime — not one release after the twin route deploys.
   * Removing the knob is part of that same step.
   */
  OrgEasyclaReturnInPath = 'ORG_EASYCLA_RETURN_IN_PATH',

  /**
   * Opens the Company Lens "all employee view" (epic #5845): the `employee-view` qualification of
   * `assertOrgLensRead` and the `employeeView` verdict on `GET /api/orgs/me/role-grants`.
   *
   * OFF by default, and the reason is sequencing, not caution about the feature itself: the gate lands
   * before the per-page stories (#5847 onward) that redact each lens endpoint, so with this ON and a page
   * not yet redacted, an employee would read that page's full data. Turn it ON only once every page story
   * has shipped. OFF is a complete no-op: no extra lookup runs and the lens behaves exactly as before.
   */
  OrgLensEmployeeView = 'LFX_ORG_LENS_EMPLOYEE_VIEW_ENABLED',
}

/**
 * True only for an explicit affirmative value. Everything else — unset, empty, `0`,
 * `false`, or a typo — is OFF.
 *
 * Default-deny is the whole safety property here. If an unrecognised value defaulted to ON,
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_JOBS=flase` would silently route production traffic at a
 * service the operator believed was still dark, and the misspelling is invisible in a
 * values.yaml diff. A typo must fail towards the path that is already known to work.
 */
export function isServerFeatureEnabled(flag: ServerFeatureFlag): boolean {
  const raw = process.env[flag];
  if (!raw) {
    return false;
  }
  const normalized = raw.trim().toLowerCase();
  return normalized === 'true' || normalized === '1' || normalized === 'yes' || normalized === 'on';
}
