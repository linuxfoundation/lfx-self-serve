# LFX One UI Helm Chart

This Helm chart deploys the LFX One UI application, which is an Angular SSR application with Express backend for LFX One.

> **Agents:** Self Serve is an Angular/Express SSR app, not a Go service, so
> the chart pattern differs from the V2 Go services. The V2 Go cross-service
> chart conventions (HTTPRoute, Heimdall RuleSet, NATS KV, ExternalSecret
> wrapper-vs-native split) are documented in
> `lfx-v2-helm/docs/service-chart-patterns.md`; only the
> ExternalSecrets section below maps to the same pattern. Deployed image
> tags, chart pins, and environment values live in `lfx-v2-argocd` (note
> that current deployment artifacts may still be named `lfx-v2-ui`).

## Configuration

### Required Configuration

The following secret values must be configured before deployment:

```yaml
environment:
  # Required: Base URL for the PCC application (used for Auth0 callbacks and redirects)
  PCC_BASE_URL:
    value: 'https://pcc.your-domain.com'

  # Required: Auth0 configuration for user authentication
  PCC_AUTH0_CLIENT_ID:
    value: 'your-auth0-client-id'
  PCC_AUTH0_CLIENT_SECRET:
    value: 'your-auth0-client-secret'

  # Required: LFX Auth configuration for service-to-service authentication
  M2M_AUTH_CLIENT_ID:
    value: 'your-lfx-auth-client-id'
  M2M_AUTH_CLIENT_SECRET:
    value: 'your-lfx-auth-client-secret'

  # Required: LFX V2 service endpoint for API calls
  LFX_V2_SERVICE:
    value: 'https://api.your-domain.com'

  # Required: NATS messaging service URL for real-time communication
  NATS_URL:
    value: 'nats://nats-server:4222'

  # Required: AI service configuration for AI features
  AI_PROXY_URL:
    value: 'https://api.openai.com/v1/chat/completions'
  AI_API_KEY:
    value: 'your-openai-api-key'

  # Required: Snowflake Analytics configuration
  SNOWFLAKE_ACCOUNT:
    value: 'your-org-account'
  SNOWFLAKE_USER:
    value: 'your-username'
  SNOWFLAKE_ROLE:
    value: 'your-read-role'
  SNOWFLAKE_DATABASE:
    value: 'your-database'
  SNOWFLAKE_WAREHOUSE:
    value: 'your-warehouse'
  SNOWFLAKE_API_KEY:
    value: 'your-private-key'

  # Required: Auth0 session secret
  PCC_AUTH0_SECRET:
    value: 'sufficiently-long-random-string'
```

#### Using Kubernetes Secrets

Environment variables can also be set from Kubernetes secrets for better security:

```yaml
environment:
  M2M_AUTH_CLIENT_SECRET:
    valueFrom:
      secretKeyRef:
        name: pcc-env-secrets
        key: m2m_client_secret

  PCC_AUTH0_CLIENT_SECRET:
    valueFrom:
      secretKeyRef:
        name: pcc-auth-secrets
        key: client_secret

  AI_API_KEY:
    valueFrom:
      secretKeyRef:
        name: pcc-ai-secrets
        key: api_key
```

### Global Parameters

| Parameter                 | Description                         | Default |
| ------------------------- | ----------------------------------- | ------- |
| `global.imageRegistry`    | Global Docker image registry        | `""`    |
| `global.imagePullSecrets` | Global Docker registry secret names | `[]`    |

### Application Parameters

| Parameter                        | Description                                                                                                                           | Default                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `replicaCount`                   | Number of replicas                                                                                                                    | `3`                                                                           |
| `strategy`                       | Kubernetes rolling update strategy. Chart default surges a full new replica set; the deployed value is `maxSurge: 1` (lfx-v2-argocd). | `{type: RollingUpdate, rollingUpdate: {maxSurge: "100%", maxUnavailable: 0}}` |
| `minReadySeconds`                | Seconds a new pod must stay Ready before the rollout counts it as available. Set to `null` to omit.                                   | `40`                                                                          |
| `terminationGracePeriodSeconds`  | Seconds Kubernetes waits before SIGKILL after SIGTERM. Must exceed `preStop.sleep` + PM2 `kill_timeout` (70s).                        | `75`                                                                          |
| `lifecycle.preStop.exec.command` | Command run inside the container before SIGTERM. Allows kube-proxy/Traefik to deregister the endpoint.                                | `["/bin/sh", "-c", "sleep 10"]`                                               |
| `image.registry`                 | Image registry                                                                                                                        | `""`                                                                          |
| `image.repository`               | Image repository                                                                                                                      | `ghcr.io/linuxfoundation/lfx-self-serve`                                      |
| `image.tag`                      | Image tag                                                                                                                             | `"latest"`                                                                    |
| `image.pullPolicy`               | Image pull policy                                                                                                                     | `IfNotPresent`                                                                |
| `imagePullSecrets`               | Image pull secrets                                                                                                                    | `[]`                                                                          |
| `nodeSelector`                   | Node labels required for scheduling                                                                                                   | `{}`                                                                          |
| `tolerations`                    | Taints the pod tolerates. Pair with `nodeSelector` to target a tainted node pool.                                                     | `[]`                                                                          |
| `affinity`                       | Node/pod affinity rules. Prefer `topologySpreadConstraints` for simple spreading.                                                     | `{}`                                                                          |
| `priorityClassName`              | PriorityClass for preemption ordering. A nonexistent class blocks scheduling.                                                         | `""`                                                                          |
| `topologySpreadConstraints`      | Spread replicas across failure domains                                                                                                | `[]`                                                                          |

`tolerations` only lets a pod land on a tainted node pool; it does not require it. Set `nodeSelector` too if the pod must land there.

### Environment Variables

#### Application Configuration

| Parameter              | Description                                  | Required | Default      |
| ---------------------- | -------------------------------------------- | -------- | ------------ |
| `environment.NODE_ENV` | Node.js environment (development/production) | No       | `production` |
| `environment.PORT`     | Application HTTP port                        | No       | `4000`       |
| `environment.ENV`      | Environment identifier for configuration     | No       | `production` |

#### Cache and System Directories

| Parameter                    | Description                       | Required | Default                              |
| ---------------------------- | --------------------------------- | -------- | ------------------------------------ |
| `environment.COREPACK_HOME`  | Corepack cache directory          | No       | `/home/appuser/.cache/node/corepack` |
| `environment.XDG_CACHE_HOME` | XDG cache directory for user data | No       | `/home/appuser/.cache`               |
| `environment.TMPDIR`         | Temporary files directory         | No       | `/tmp`                               |

#### PCC Application Configuration

| Parameter                  | Description                                  | Required | Default                     |
| -------------------------- | -------------------------------------------- | -------- | --------------------------- |
| `environment.PCC_BASE_URL` | Base URL for PCC app (callbacks & redirects) | **Yes**  | `https://pcc.k8s.orb.local` |

#### Auth0 Configuration (User Authentication)

| Parameter                               | Description                              | Required | Default                                            |
| --------------------------------------- | ---------------------------------------- | -------- | -------------------------------------------------- |
| `environment.PCC_AUTH0_ISSUER_BASE_URL` | Auth0 issuer base URL                    | No       | `https://linuxfoundation-dev.auth0.com/`           |
| `environment.PCC_AUTH0_AUDIENCE`        | Auth0 API audience identifier            | No       | `https://api-gw.dev.platform.linuxfoundation.org/` |
| `environment.PCC_AUTH0_CLIENT_ID`       | Auth0 client ID (secret)                 | **Yes**  | -                                                  |
| `environment.PCC_AUTH0_CLIENT_SECRET`   | Auth0 client secret (secret)             | **Yes**  | -                                                  |
| `environment.PCC_AUTH0_SECRET`          | Auth0 session secret (sufficiently long) | **Yes**  | -                                                  |

#### LFX Auth Configuration (Service-to-Service)

| Parameter                              | Description                                   | Required | Default                                            |
| -------------------------------------- | --------------------------------------------- | -------- | -------------------------------------------------- |
| `environment.M2M_AUTH_ISSUER_BASE_URL` | LFX Auth issuer base URL                      | No       | `https://linuxfoundation-dev.auth0.com/`           |
| `environment.M2M_AUTH_AUDIENCE`        | LFX Auth API audience identifier              | No       | `https://api-gw.dev.platform.linuxfoundation.org/` |
| `environment.M2M_AUTH_CLIENT_ID`       | LFX Auth client ID for M2M authentication     | **Yes**  | -                                                  |
| `environment.M2M_AUTH_CLIENT_SECRET`   | LFX Auth client secret for M2M authentication | **Yes**  | -                                                  |

#### External Services

| Parameter                       | Description                            | Required | Default                                                          |
| ------------------------------- | -------------------------------------- | -------- | ---------------------------------------------------------------- |
| `environment.LFX_V2_SERVICE`    | LFX V2 API service endpoint            | **Yes**  | -                                                                |
| `environment.QUERY_SERVICE_URL` | Query service URL for resource queries | No       | `http://query-service.default.svc.cluster.local/query/resources` |
| `environment.NATS_URL`          | NATS messaging server URL              | **Yes**  | -                                                                |

#### Campaign Service Cutover

Campaign endpoints are being moved off this application's vendor-direct integrations and onto
lfx-v2-campaign-service one at a time (LFXV2-3070). Each move is gated so it can be reversed by
changing a value here rather than by shipping a revert.

| Parameter                                                                     | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Required | Default  |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | -------- |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_JOBS`                               | Serves campaign job status from campaign-service; see the accepted values below                                                                                                                                                                                                                                                                                                                                                                                                                                | No       | `"true"` |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_BRIEFS`                             | Persists the generated brief in campaign-service instead of only in the browser tab                                                                                                                                                                                                                                                                                                                                                                                                                            | No       | `"true"` |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_CREATE`                             | Creates campaigns through campaign-service instead of the per-platform Express services — deploy only after STATUS_TOGGLE converges                                                                                                                                                                                                                                                                                                                                                                            | No       | `"true"` |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_DEMAND_GEN`                         | Allows Demand Gen Google campaigns. Requires a campaign-service that understands `googleAdsConfig.channel` (LFXV2-3257)                                                                                                                                                                                                                                                                                                                                                                                        | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_CHANNELS`                    | Offers Performance Max, Video and Display. Allows a Performance Max or Display CREATE; Video is only ever offered, never unlocked, because the Google Ads API cannot create one. Requires a campaign-service that knows those `googleAdsConfig.channel` values                                                                                                                                                                                                                                                 | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_BIDDING`                            | Offers the per-platform Bidding control (Automatic or Manual max CPC) for LinkedIn, Meta, Microsoft Ads and Reddit (#3299). Requires [campaign-service #332](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/332) deployed and the create pipeline on; see `values.yaml`                                                                                                                                                                                                                       | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_MICROSOFT_SCHEDULE`                 | Applies the flight dates to Microsoft Ads, sent as `microsoftConfig.startDate` / `endDate`. Requires [campaign-service #409](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/409) deployed (v1.0.21 drops the dates silently) and the create pipeline on; see `values.yaml`                                                                                                                                                                                                                    | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_MICROSOFT_NEGATIVE_KEYWORDS`        | Sends the reviewed Microsoft negative keywords at create, as `microsoftConfig.negativeKeywords`. Mirrors campaign-service's `MICROSOFT_CREATE_NEGATIVE_KEYWORDS_ENABLED` (set both together) and needs the create pipeline on; see `values.yaml`                                                                                                                                                                                                                                                               | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_TWITTER_CREATE`                     | Offers X (`twitter-ads`) in the create flow, sent as `twitterConfig` (budget, flight dates, an authored promoted-only tweet, optional image). A product decision rather than a release wait: campaign-service creates X campaigns from v1.0.21. Requires the create pipeline on; see `values.yaml`                                                                                                                                                                                                             | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_TWITTER_GEO_TARGETS`                | Sends the X section's locations at create, as `twitterConfig.geoTargets`. Mirrors campaign-service's `TWITTER_CREATE_TARGETING_ENABLED` (set both together) and needs `..._TWITTER_CREATE` on; see `values.yaml`                                                                                                                                                                                                                                                                                               | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_TWITTER_WEBSITE_CONVERSIONS`        | Defaults an events brief's X campaign to website conversions, sent as `twitterConfig.goal` with the BFF-filled web event tag. Mirrors campaign-service's `TWITTER_WEBSITE_CONVERSIONS_ENABLED` (set both together) and needs `..._TWITTER_CREATE` on and `CAMPAIGN_TWITTER_WEB_EVENT_TAG` set; see `values.yaml`                                                                                                                                                                                               | No       | off      |
| `environment.CAMPAIGN_TWITTER_WEB_EVENT_TAG`                                  | The LF X account's web event tag id (1-32 letters or digits). The BFF fills `twitterConfig.primaryWebEventTag` from it; never sent to the browser. Empty means X event campaigns stay on website clicks                                                                                                                                                                                                                                                                                                        | No       | empty    |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_INSTAGRAM_DSA`                 | Collects the Meta Instagram account id and EU/EEA DSA beneficiary/payor, sent as `metaConfig.instagramUserId` / `dsaBeneficiary` / `dsaPayor`, and blocks Create until they are filled in where Meta needs them. Requires [campaign-service #414](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/414) deployed and the create pipeline on; see `values.yaml`                                                                                                                                  | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_GEO_SEARCH`                  | Replaces the Implement tab's typed postal-code geo target id with a search of Google's geo target table. Requires [campaign-service #411](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/411) released and deployed (older releases have no suggest route) and the create pipeline on; see `values.yaml`                                                                                                                                                                                      | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_GEO_TARGET_TYPE`             | Offers Google location targeting by presence or by presence or interest, sent as `googleAdsConfig.geoTargetType`. Requires a deployed campaign-service release that includes [campaign-service #700](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/700) (the first release after v1.0.46) and the create pipeline on; see `values.yaml`                                                                                                                                                      | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_COUNTDOWN`                   | Offers a countdown-to-the-event headline on a Google Search create, sent as `googleAdsConfig.headlineCountdown`. Requires a deployed campaign-service release that includes [campaign-service #916](https://github.com/linuxfoundation/lfx-v2-campaign-service/issues/916) with its `GOOGLE_ADS_COUNTDOWN_ENABLED` on, and the create pipeline on; see `values.yaml`                                                                                                                                           | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_DEMAND_GEN_CHANNELS`         | Offers a channel choice on a Google Demand Gen create (YouTube in-stream, in-feed, Shorts, Discover, Gmail, Display), sent as `googleAdsConfig.demandGenChannels`. Requires a deployed campaign-service release that includes [campaign-service #967](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/967) with `GOOGLE_ADS_DEMAND_GEN_CHANNELS_ENABLED` on, and the create pipeline on; see `values.yaml`                                                                                     | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_COMBINED_AUDIENCES`          | Offers a combined audience picker on a Google Display create (LF marketing only), sent as `googleAdsConfig.combinedAudiences`. Requires a deployed campaign-service release that includes [campaign-service #973](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/973) with `GOOGLE_ADS_COMBINED_AUDIENCES_ENABLED` on, and the create pipeline on; see `values.yaml`                                                                                                                          | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_FREQUENCY_CAP`               | Offers a frequency cap on a Google Display create (at most N impressions per person per day, week or month), sent as `googleAdsConfig.frequencyCap`. Requires a deployed campaign-service release that includes [campaign-service #920](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/920) with `GOOGLE_ADS_FREQUENCY_CAP_ENABLED` on, and the create pipeline on; see `values.yaml`                                                                                                         | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_CONTENT_SUITABILITY`         | Offers content exclusions on a Google Display or Demand Gen create (Google content labels the ads stay away from), sent as `googleAdsConfig.excludedContentLabels`. Requires a deployed campaign-service release that includes [campaign-service #970](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/970) with `GOOGLE_ADS_CONTENT_SUITABILITY_ENABLED` on, and the create pipeline on; see `values.yaml`                                                                                    | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_TRACKING`                    | Offers Advanced tracking on a Google create (a tracking template, final URL suffix and custom parameters), sent as `googleAdsConfig.trackingUrlTemplate` / `finalUrlSuffix` / `urlCustomParameters`. Requires a deployed campaign-service release that includes [campaign-service #960](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/960) with `GOOGLE_ADS_TRACKING_ENABLED` on, and the create pipeline on; see `values.yaml`                                                              | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_TOTAL_BUDGET`                | Offers a total budget for the whole flight on a Google Search, Performance Max or Demand Gen create, sent as `googleAdsConfig.lifetimeBudget`. Requires a deployed campaign-service release that includes [campaign-service #958](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/958) with `GOOGLE_ADS_TOTAL_BUDGET_ENABLED` on, and the create pipeline on; see `values.yaml`                                                                                                                | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_ASSETS`                      | Offers a PNG/JPEG image upload in the Reddit create section, sent as `imageAssetId` (decision D3). Requires campaign-service's creative-asset URL signing configured (`CREATIVE_ASSET_URL_SIGNING_KEY` + `CREATIVE_ASSET_PUBLIC_BASE_URL`) and the create pipeline on; see `values.yaml`                                                                                                                                                                                                                       | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_CONVERSION_EVENT`            | Offers the Reddit conversion event of a `conversions` campaign, sent as `redditConfig.conversionEvent`. Requires campaign-service deployed with `REDDIT_CONVERSION_EVENT_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                                                        | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_CUSTOM_AUDIENCES`            | Offers Reddit custom audiences to target and to exclude, sent as `redditConfig.customAudienceIds` / `excludedCustomAudienceIds`, and serves their picker's read. Requires campaign-service deployed with `REDDIT_CUSTOM_AUDIENCES_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                               | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_AUDIENCE_CREATE`             | Serves `POST /api/campaigns/reddit/retargeting-audiences` and offers "Create audience" beside the Reddit custom-audience picker (website visitors or campaign engagement), only to `global_marketing_ops`. Requires campaign-service with `REDDIT_AUDIENCE_CREATE_ENABLED` on; see `values.yaml`                                                                                                                                                                                                               | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_TARGETING_EXCLUSIONS`        | Accepts Reddit excluded communities and countries (`redditConfig.excludedSubreddits`, `excludedGeoTargets`). Requires campaign-service with `REDDIT_TARGETING_EXCLUSIONS_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                                                        | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_SUBCOUNTRY_GEO`              | Accepts Reddit regions, cities and DMAs (`redditConfig.subCountryGeoTargets`). Requires campaign-service with `REDDIT_SUBCOUNTRY_GEO_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                                                                                            | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_TARGETING_RESOLUTION`        | Offers the Reddit section's subreddits and interests for editing on the Implement tab; campaign-service resolves to Reddit's names and ids before creating anything (refusing unknown ones). Changes no request field. Requires campaign-service with `REDDIT_TARGETING_RESOLUTION_ENABLED` on; see `values.yaml`                                                                                                                                                                                              | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_PLACEMENTS`                  | Accepts Reddit placements, devices and audience expansion (`redditConfig.placements`, `platforms`, `expandTargeting`). Requires campaign-service with `REDDIT_PLACEMENT_TARGETING_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                                               | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_DAILY_BUDGET`                | Accepts a Reddit budget type (`redditConfig.budgetType`, `lifetime` or `daily`). Requires campaign-service with `REDDIT_DAILY_BUDGET_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                                                                                            | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_GENDER_LANGUAGE_DAYPARTING`  | Accepts Reddit gender, language and dayparting (`redditConfig.gender`, `languages`, `schedule`). Requires campaign-service with `REDDIT_GENDER_LANGUAGE_DAYPARTING_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                                                              | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_AD_PER_VARIANT`              | Holds an authored-post Reddit create to one ad per variant's rules (at most 5 variants, each headline 1 to 300 characters). Gates no new field, so off changes nothing. Requires campaign-service with `REDDIT_AD_PER_VARIANT_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                   | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_VIDEO`                       | Accepts a Reddit video post from stored assets (`redditConfig.videoAssetId`, an MP4, and `thumbnailAssetId`, a PNG or JPEG), and lets the upload take an MP4. Requires campaign-service with `REDDIT_VIDEO_ENABLED` on and `..._REDDIT_ASSETS` on; see `values.yaml`                                                                                                                                                                                                                                           | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_CAROUSEL`                    | Accepts a Reddit carousel post (`redditConfig.carouselCards`, 2 to 6 stored PNG or JPEG cards) and offers its editor on the Implement tab. Requires campaign-service with `REDDIT_CAROUSEL_ENABLED` on and `..._REDDIT_ASSETS` on; see `values.yaml`                                                                                                                                                                                                                                                           | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_NEGATIVE_KEYWORDS_AT_CREATE` | Accepts Reddit negative keywords at create (`redditConfig.negativeKeywords`, Broad only) and offers their editor on the Implement tab. Requires campaign-service with `REDDIT_NEGATIVE_KEYWORDS_AT_CREATE_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                       | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_ADGROUP_BUDGETS`             | Accepts Reddit per-ad-group budgets (`redditConfig.adGroupBudgets`, campaign budget optimization off) and offers the toggle on the Implement tab. Requires campaign-service with `REDDIT_ADGROUP_BUDGETS_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                        | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_SPEND_CAP`                   | Accepts a Reddit campaign spend cap (`redditConfig.spendCap`) and offers the box on the Implement tab. Requires campaign-service with `REDDIT_SPEND_CAP_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                                                                         | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_LEAD_GENERATION`             | Offers the Reddit Lead Generation objective (`redditConfig.objective` `lead_generation`) in the Implement tab. Requires campaign-service with `REDDIT_LEAD_GENERATION_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                                                           | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_MANUAL_CPM_CPV`              | With per-ad-group budgets, offers a Reddit manual CPM bid on Awareness (3.50 to 100) and a CPV15 bid on 15-second Video Views. Requires campaign-service with `REDDIT_MANUAL_CPM_CPV_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                                            | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_PIXEL_LIST`                  | Serves the Reddit pixel read (`GET /api/campaigns/reddit/pixels`) for the `conversionPixelId` picker, only to `global_marketing_ops`. Requires campaign-service with `REDDIT_PIXEL_LIST_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                                         | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_AD_RESULTS`                  | Offers Reddit results by ad group and by ad on the Monitor's audience panel (`dimensions=ad_group&dimensions=ad`). Requires campaign-service with `REDDIT_AUDIENCE_AD_DIMENSIONS_ENABLED` on ([#890](https://github.com/linuxfoundation/lfx-v2-campaign-service/issues/890)); see `values.yaml`                                                                                                                                                                                                                | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_ASSETS`                      | Offers the brief's stored image library in each Google creative image slot — upload, or pick a stored image that fits the slot — sent as `{ imageAssetId }` entries beside pasted image URLs. NOT about URL signing: Google's dispatch POSTs the stored bytes to `assets:mutate`. Requires a campaign-service from v1.0.21 and the create pipeline on; see `values.yaml`                                                                                                                                       | No       | `"true"` |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_ASSETS`                        | Offers a PNG/JPEG image upload in the Meta create section, sent as `imageAssetId` on every ad. NOT about URL signing: Meta's dispatch uploads the stored bytes to the ad account's image library. Requires a campaign-service from v1.0.21 and the create pipeline on; see `values.yaml`                                                                                                                                                                                                                       | No       | `"true"` |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_ASSETS`                    | Offers a PNG/JPEG image upload in the LinkedIn create section, sent as `imageAssetId` on every variant (the dark post's thumbnail). NOT about URL signing: LinkedIn's dispatch uploads the stored bytes through the Images API. Requires a campaign-service from v1.0.21 and the create pipeline on; see `values.yaml`                                                                                                                                                                                         | No       | `"true"` |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_ACCOUNT_SELECTION`         | Lets `global_marketing_ops` choose the LinkedIn ad account a campaign is created in, from campaign-service's `create-account` list, sent as `linkedInConfig.adAccountId` (never for the default account). Everyone else sees the default read-only. Requires [campaign-service #581](https://github.com/linuxfoundation/lfx-v2-campaign-service/issues/581) (v1.0.37) deployed with `LINKEDIN_ADS_ACCOUNT_SELECTION_ENABLED` on, and the create pipeline on; see `values.yaml`                                 | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_CALL_TO_ACTION`            | Accepts a LinkedIn variant's call to action on create (`linkedInConfig.variants[i].callToAction`). Requires campaign-service v1.0.38 deployed with `LINKEDIN_ADS_CALL_TO_ACTION_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                                                 | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_TEXT_ADS`                  | Accepts a LinkedIn Text Ads create (`linkedInConfig.format: "text"` with `linkedInConfig.textAds`). Requires campaign-service v1.0.38 deployed with `LINKEDIN_ADS_TEXT_ADS_ENABLED` on, and bidding on; see `values.yaml`                                                                                                                                                                                                                                                                                      | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_VIDEO`                     | Accepts LinkedIn video ads on create (`linkedInConfig.variants[i].videoAssetId`, an MP4 uploaded to the brief). Requires campaign-service v1.0.38 deployed with `LINKEDIN_ADS_VIDEO_ENABLED` on, and LinkedIn assets on; see `values.yaml`                                                                                                                                                                                                                                                                     | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_TARGET_COST`               | Accepts a LinkedIn target cost on automatic bidding (`linkedInConfig.bidding.targetAmount`, USD). Requires [campaign-service #674](https://github.com/linuxfoundation/lfx-v2-campaign-service/issues/674) deployed with `LINKEDIN_ADS_TARGET_COST_ENABLED` on, and bidding on; see `values.yaml`                                                                                                                                                                                                               | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_TARGETING`                 | Accepts a LinkedIn create's own targeting (`linkedInConfig.targeting`). Requires campaign-service deployed with `LINKEDIN_ADS_TARGETING_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                                                                                         | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_CONVERSIONS`               | Accepts a LinkedIn create's objective and conversion rules (`linkedInConfig.objective`, `linkedInConfig.conversions`) and answers the conversion rule read. Requires campaign-service deployed with `LINKEDIN_ADS_CONVERSIONS_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                   | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_LEAD_GEN`                  | Accepts a LinkedIn Lead Gen Form create (`linkedInConfig.objective: "lead_generation"`, `leadGenForm`, `leadGenCallToAction`) and answers the lead form read. Requires campaign-service deployed with `LINKEDIN_ADS_LEAD_GEN_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                    | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_CAROUSEL`                  | Accepts a LinkedIn carousel create (`linkedInConfig.format: "carousel"`, `carouselCards`, `carouselIntroText`). Requires campaign-service v1.0.44 deployed with `LINKEDIN_ADS_CAROUSEL_ENABLED` on, and LinkedIn assets on; see `values.yaml`                                                                                                                                                                                                                                                                  | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_DOCUMENT`                  | Accepts a LinkedIn document create (`linkedInConfig.format: "document"`, `documentAssetId`, `documentTitle`, `documentIntroText`) and a PDF upload. Requires campaign-service v1.0.44 deployed with `LINKEDIN_ADS_DOCUMENT_ENABLED` on, and LinkedIn assets on; see `values.yaml`                                                                                                                                                                                                                              | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_BOOST`                     | Accepts a LinkedIn boost create (`linkedInConfig.format: "boost"`, `boostPost`). Requires a campaign-service release carrying #673 deployed with `LINKEDIN_ADS_BOOST_POST_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                                                       | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_DELIVERY_OPTIONS`          | Accepts LinkedIn Audience Expansion and Audience Network choices (`linkedInConfig.audienceExpansionEnabled`, `offsiteDeliveryEnabled`). Requires campaign-service v1.0.44 deployed with `LINKEDIN_ADS_DELIVERY_OPTIONS_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                          | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_CREATIVE_ROTATION`         | Accepts the LinkedIn creative rotation (`linkedInConfig.creativeSelection`, `OPTIMIZED` or `ROUND_ROBIN`). Requires a campaign-service release carrying #963 deployed with `LINKEDIN_ADS_CREATIVE_ROTATION_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                      | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_EXTRA_TARGETING_FACETS`    | Accepts LinkedIn age ranges, genders and years of experience in a create's custom targeting (`ageRanges`, `genders`, `yearsOfExperienceRanges`). Requires a campaign-service release carrying #975 deployed with `LINKEDIN_ADS_EXTRA_TARGETING_FACETS_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                           | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_TRAFFIC_MANUAL_BID`        | Accepts the LinkedIn `traffic` objective with a manual bid (a Website visits campaign with a manual CPC). Requires a campaign-service release carrying #676 deployed with `LINKEDIN_ADS_TRAFFIC_MANUAL_BID_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                      | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_SCHEDULE_UPDATE`           | Offers **Change end date** on LinkedIn rows of the Optimize tab and serves `PATCH /api/campaigns/:campaignId/schedule`. Requires campaign-service v1.0.72+ deployed with `LINKEDIN_ADS_SCHEDULE_UPDATE_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                          | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_SCHEDULE_UPDATE`             | Offers **Change end date** on Reddit rows of the Optimize tab and serves `PATCH /api/campaigns/:campaignId/schedule` for Reddit. Requires a campaign-service release carrying #903 deployed with `REDDIT_SCHEDULE_UPDATE_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                        | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_SCHEDULE_UPDATE`             | Offers **Change end date** with an optional start date on Google Ads rows of the Optimize tab and serves `PATCH /api/campaigns/:campaignId/schedule` for Google Ads. Requires a campaign-service release carrying #925 deployed with `GOOGLE_ADS_SCHEDULE_UPDATE_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_SCHEDULE_UPDATE`               | Offers **Change end date** on Meta rows of the Optimize tab and serves `PATCH /api/campaigns/:campaignId/schedule` for Meta. Requires a campaign-service release carrying #979 deployed with `META_SCHEDULE_UPDATE_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                              | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_TARGETING_UPDATE`            | Offers **Change targeting** on Reddit rows of the Optimize tab and serves `GET` and `PATCH /api/campaigns/:campaignId/targeting` for Reddit. Requires a campaign-service release carrying #909 and #912 deployed with `REDDIT_TARGETING_UPDATE_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                  | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_KEYWORD_ADD`                 | Offers **Add keywords** in a Reddit row's keyword-targeting panel on the Optimize tab and serves `POST /api/campaigns/:campaignId/keyword-targeting/additions`. Requires a campaign-service release carrying #891 deployed with `REDDIT_KEYWORD_ADD_ENABLED` and `REDDIT_KEYWORD_TARGETING_WRITES_ENABLED` on; see `values.yaml`                                                                                                                                                                               | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_KEYWORD_ADD`                 | Offers **Add keywords** on Google Search rows of the Optimize tab and serves `POST /api/campaigns/:campaignId/google-keywords/additions`. Requires a campaign-service release carrying #926 deployed with `GOOGLE_ADS_KEYWORD_ADD_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                               | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_AD_ADD`                        | Serves `POST /api/campaigns/:campaignId/meta-ads`, to add one ad to a live Meta campaign. Requires a campaign-service release carrying #1105 and #1125 deployed with `META_AD_ADD_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                                               | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_BID_STRATEGY_UPDATE`         | Offers **Bid strategy** on Google Ads rows of the Optimize tab and serves `GET`/`PATCH /api/campaigns/:campaignId/google-bid-strategy`. Requires a campaign-service release carrying #957 deployed with `GOOGLE_ADS_BID_STRATEGY_UPDATE_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                         | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_NEGATIVE_KEYWORD_REMOVE`     | Offers **Negatives** on Google Search rows of the Optimize tab and serves `GET /api/campaigns/:campaignId/google-negatives` and its two writes. Requires a campaign-service release carrying #961 deployed with `GOOGLE_ADS_NEGATIVE_KEYWORD_REMOVE_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                             | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_ENTITY_STATUS`               | Offers **Ad groups** on Reddit rows of the Optimize tab, to pause or resume one ad group or ad, and serves `GET /api/campaigns/:campaignId/reddit-entities` and the two `reddit-{ad-groups\|ads}/:entityId/status` levers. Requires a campaign-service release carrying #908 and #911 deployed with `REDDIT_ENTITY_STATUS_ENABLED` on; see `values.yaml`                                                                                                                                                       | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_AD_CREATIVE_UPDATE`          | Offers **Change creative** on ads in the Reddit **Ad groups** panel of the Optimize tab and serves `POST /api/campaigns/:campaignId/reddit-ads/:adId/creative`. Requires campaign-service with `REDDIT_AD_CREATIVE_UPDATE_ENABLED` on, the entity-status flag, and the create pipeline; see `values.yaml`                                                                                                                                                                                                      | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_AUDIENCE_TARGETING`            | Offers Meta ad set audience targeting, sent as `metaConfig.targeting`: age, gender and Advantage+ audience for every campaign manager, custom audiences only for `global_marketing_ops`. Requires [campaign-service #550](https://github.com/linuxfoundation/lfx-v2-campaign-service/issues/550) (v1.0.37) deployed with `META_AUDIENCE_TARGETING_ENABLED` on, and the create pipeline on; see `values.yaml`                                                                                                   | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_CALL_TO_ACTION`                | Offers the Meta ad button, sent as `metaConfig.callToAction`. Requires campaign-service v1.0.38 deployed with `META_CALL_TO_ACTION_ENABLED` on, and the create pipeline on; see `values.yaml`                                                                                                                                                                                                                                                                                                                  | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_CONVERSION_EVENT`              | Offers the Meta conversion event of a `conversions` campaign, sent as `metaConfig.conversionEvent`. Requires campaign-service v1.0.38 deployed with `META_CONVERSION_EVENT_ENABLED` on, and the create pipeline on; see `values.yaml`                                                                                                                                                                                                                                                                          | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_OPTIMIZATION_GOAL`             | Offers the Meta optimization goal of a `traffic` campaign, sent as `metaConfig.optimizationGoal`. Requires campaign-service v1.0.38 deployed with `META_OPTIMIZATION_GOAL_ENABLED` on, and the create pipeline on; see `values.yaml`                                                                                                                                                                                                                                                                           | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_ATTRIBUTION_SETTING`           | Offers the Meta attribution setting of a `conversions` campaign, sent as `metaConfig.attributionSetting`. Requires campaign-service with `META_ATTRIBUTION_SETTING_ENABLED` on (lfx-v2-campaign-service#964), and the create pipeline on; see `values.yaml`                                                                                                                                                                                                                                                    | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_LEAD_FORMS`                    | Offers the Meta `leads` objective with an existing Instant Form, sent as `metaConfig.leadFormId`, only for `global_marketing_ops`. Requires campaign-service v1.0.38 deployed with `META_LEAD_FORMS_ENABLED` on, and the create pipeline on; see `values.yaml`                                                                                                                                                                                                                                                 | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_INTEREST_TARGETING`            | Accepts Meta interests on create (`metaConfig.targeting.interests`) and opens the Meta targeting search. Requires campaign-service v1.0.37 deployed with `META_INTEREST_TARGETING_ENABLED` (and `META_TARGETING_SEARCH_ENABLED`) on; see `values.yaml`                                                                                                                                                                                                                                                         | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_BEHAVIOR_TARGETING`            | Accepts Meta behaviors and job titles on create (`behaviors`, `workPositions`) and opens the Meta targeting search. Requires `META_BEHAVIOR_TARGETING_ENABLED` (and `META_TARGETING_SEARCH_ENABLED`) on; see `values.yaml`                                                                                                                                                                                                                                                                                     | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_LOCALE_TARGETING`              | Accepts Meta languages on create (`metaConfig.targeting.locales`). Requires `META_LOCALE_TARGETING_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                                                                                                                              | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_DEVICE_TARGETING`              | Accepts Meta device targeting on create (`metaConfig.targeting.devicePlatforms`). Requires campaign-service v1.0.37 deployed with `META_DEVICE_TARGETING_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                                                                        | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_OS_TARGETING`                  | Accepts Meta operating-system targeting on create (`metaConfig.targeting.userOs`). Requires campaign-service v1.0.37 deployed with `META_OS_TARGETING_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                                                                           | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_REGION_TARGETING`              | Accepts Meta regions and cities on create (`metaConfig.targeting.regions`, `cities`) and opens the Meta location search. Requires campaign-service v1.0.44 deployed with `META_REGION_TARGETING_ENABLED` (and `META_TARGETING_SEARCH_ENABLED`) on; see `values.yaml`                                                                                                                                                                                                                                           | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_AD_SCHEDULE`                   | Accepts a Meta ad schedule on create (`metaConfig.adSchedule`, lifetime budgets only). Requires campaign-service v1.0.37 deployed with `META_AD_SCHEDULE_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                                                                        | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_FREQUENCY_CAP`                 | Accepts a Meta frequency cap on create (`metaConfig.frequencyCap`, awareness only). Requires campaign-service v1.0.37 deployed with `META_FREQUENCY_CAP_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                                                                         | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_MORE_OPTIMIZATION_GOALS`       | Accepts Meta's other optimization goals on create (`metaConfig.optimizationGoal`). Requires campaign-service v1.0.80 or later deployed with `META_MORE_OPTIMIZATION_GOALS_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                                                       | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_WEBSITE_LEADS`                 | Accepts a conversion event on the Meta Leads objective on create (`metaConfig.conversionEvent` with a `pixelId`). Requires campaign-service v1.0.80 or later deployed with `META_WEBSITE_LEADS_ENABLED` on, and `..._META_LEAD_FORMS` on; see `values.yaml`                                                                                                                                                                                                                                                    | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_CAROUSEL`                      | Accepts Meta carousel ads on create (`metaConfig.format: carousel`, 2 to 10 cards). Requires campaign-service v1.0.44 deployed with `META_CAROUSEL_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                                                                              | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_CAROUSEL_CARD_LINKS`           | Accepts a page of its own per Meta carousel card on create (`metaConfig.variants[].linkUrl`). Requires campaign-service v1.0.80 or later deployed with `META_CAROUSEL_CARD_LINKS_ENABLED` on, and `..._META_CAROUSEL` on                                                                                                                                                                                                                                                                                       | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_CAROUSEL_VIDEO`                | Accepts a stored video per Meta carousel card on create (`videoAssetId` on a card). Requires campaign-service v1.0.80 or later deployed with `META_CAROUSEL_VIDEO_ENABLED` on, and `..._META_CAROUSEL` and `..._META_VIDEO` on                                                                                                                                                                                                                                                                                 | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_VIDEO`                         | Accepts Meta video ads on create (`metaConfig.variants[].videoAssetId`, a stored MP4, with no image but a thumbnail where `..._META_VIDEO_THUMBNAIL` is on), and lets the upload take an MP4. Requires campaign-service v1.0.38 or later deployed with `META_VIDEO_ENABLED` on and `..._META_ASSETS` on; see `values.yaml`                                                                                                                                                                                     | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_VIDEO_THUMBNAIL`               | Accepts a stored image as a Meta video ad's thumbnail on create (`imageAssetId` beside `videoAssetId`). Requires campaign-service v1.0.80 or later deployed with `META_VIDEO_THUMBNAIL_ENABLED` on, and `..._META_VIDEO` on                                                                                                                                                                                                                                                                                    | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_LEAD_FORM_MEDIA`               | Accepts video ads, or a carousel of image cards, on a Meta create with a lead form. Requires campaign-service v1.0.80 or later deployed with `META_LEAD_FORM_MEDIA_ENABLED` on, `..._META_LEAD_FORMS` on, and the flag of the format used                                                                                                                                                                                                                                                                      | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_INSTAGRAM_ACCOUNT_LIST`        | Opens the read of the Meta ad account's Instagram accounts and offers them as a list (404 while off). Requires campaign-service v1.0.80 or later deployed, and `..._META_INSTAGRAM_DSA` on; see `values.yaml`                                                                                                                                                                                                                                                                                                  | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_META_AUDIENCE_ESTIMATE`             | Opens the estimate of a Meta campaign's audience size before it is created (404 while off). Requires campaign-service v1.0.80 or later deployed with `META_AUDIENCE_ESTIMATE_ENABLED` on; see `values.yaml`                                                                                                                                                                                                                                                                                                    | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_MICROSOFT_ASSETS`                   | Offers a PNG/JPEG image upload in the Microsoft create section, sent as `imageAssetId` and attached as an image ad extension (at most 76,800 bytes). NOT about URL signing: Microsoft's dispatch uploads the stored bytes to the account's media library. Requires a campaign-service from v1.0.21 and the create pipeline on; see `values.yaml`                                                                                                                                                               | No       | `"true"` |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_STATUS_TOGGLE`                      | Serves campaign pause/resume from campaign-service, which is what makes Google Ads and LinkedIn pausable — see below                                                                                                                                                                                                                                                                                                                                                                                           | No       | `"true"` |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_INSIGHTS`                           | Serves the Google Ads keyword and audience reads from campaign-service, scoped to the project's own campaigns — REQUIRES [campaign-service #190](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/190) deployed first; CHANGES THE NUMBERS — see the flag's own note in `values.yaml`                                                                                                                                                                                                           | No       | on       |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_KEYWORD_ACTIONS`                    | Serves keyword pause/remove from campaign-service — REQUIRES [campaign-service #191](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/191) deployed first; the legacy path is already broken without the GADS\_\* vars. NOTE: two request-boundary changes apply even with this OFF, deliberately — a 50-row cap and a malformed-id refusal on `/keywords/actions`; see `values.yaml`                                                                                                           | No       | on       |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_HUBSPOT_UTM`                        | Serves the HubSpot campaign UTM lookup and create from campaign-service — REQUIRES [campaign-service #193](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/193) deployed first, see below                                                                                                                                                                                                                                                                                                      | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_MONITOR`                            | Serves the LinkedIn, Meta and Reddit account monitors from campaign-service and enables the campaign-service-only Microsoft, X and HubSpot monitor routes (#2519) — reads with the project's OWN connection only — and Google Ads account discovery, which is root-only because a project with no connection of its own is answered from the LF system credential and can list LF-wide accounts; a mixed rollout is safe (an off pod refuses a connection-picked read with a retryable 409); see `values.yaml` | No       | off      |
| `environment.LFX_CUTOVER_CAMPAIGN_SERVICE_MONITOR_ACCOUNT_SCOPE`              | Asks campaign-service for every campaign on the shared account (campaign-service#672 `scope=account`), each labeled with its recording project or as created outside LFX (#6209); sent only for callers with project `global_marketing_ops`; needs campaign-service `ACCOUNT_MONITOR_ACCOUNT_SCOPE_ENABLED` on first                                                                                                                                                                                           | No       | off      |

`..._JOBS` now defaults to `"true"` (LFXV2-3325), the first step of the enable order below.
**`..._JOBS` must stay on, and comes off LAST.** With `..._CREATE` enabled campaign-service mints
UUID job ids, so the earlier "no UUID can exist" argument no longer applies: a pod with JOBS off
skips the id-shape check entirely and answers a terminal `not_found` for a campaign that is
running and spending. On rollback, turn `..._CREATE` off first and keep `..._JOBS` on until
outstanding UUID jobs have drained.

The **create pipeline** is four of the flags above, and they must reach the cluster ONE AT A
TIME, each converging before the next:

```text
JOBS  →  BRIEFS  →  STATUS_TOGGLE  →  CREATE
```

The remaining flags in the table -- `..._DEMAND_GEN`, `..._GOOGLE_CHANNELS`, `..._BIDDING`, `..._MICROSOFT_SCHEDULE`, `..._GOOGLE_GEO_SEARCH`, `..._GOOGLE_GEO_TARGET_TYPE`, `..._GOOGLE_DEMAND_GEN_CHANNELS`, `..._GOOGLE_COMBINED_AUDIENCES`, `..._GOOGLE_FREQUENCY_CAP`, `..._GOOGLE_CONTENT_SUITABILITY`, `..._GOOGLE_TOTAL_BUDGET`, `..._GOOGLE_TRACKING`, `..._GOOGLE_COUNTDOWN`, `..._META_INSTAGRAM_DSA`, `..._META_AUDIENCE_TARGETING`, the four Meta ad-choice flags (`..._META_CALL_TO_ACTION`, `..._META_CONVERSION_EVENT`, `..._META_OPTIMIZATION_GOAL`, `..._META_ATTRIBUTION_SETTING`), `..._META_LEAD_FORMS`, the three Meta detailed-targeting flags, `..._TWITTER_CREATE`, `..._INSIGHTS`,
`..._KEYWORD_ACTIONS`, `..._HUBSPOT_UTM`, the creative-asset flags (`..._REDDIT_ASSETS`, `..._GOOGLE_ASSETS`, `..._META_ASSETS`) and `..._MONITOR`
-- are NOT part of this enable order. They gate later, independent moves, each
with its own prerequisite noted in the table. Their defaults now differ, and the difference
matters to an operator deciding whether an override is needed:

- `..._INSIGHTS` and `..._KEYWORD_ACTIONS` default **ON**. The brokered routes exist in
  campaign-service, so no override is required to use them — and an override back to `"false"` is
  NOT a safe rollback wherever the `GADS_*` credentials have been removed, because the legacy arm
  then calls `getGadsClient()`, which throws before any read.
- `..._DEMAND_GEN`, `..._GOOGLE_CHANNELS`, `..._BIDDING`, `..._MICROSOFT_SCHEDULE`, `..._GOOGLE_GEO_SEARCH`, `..._GOOGLE_GEO_TARGET_TYPE`, `..._GOOGLE_DEMAND_GEN_CHANNELS`, `..._GOOGLE_COMBINED_AUDIENCES`, `..._GOOGLE_FREQUENCY_CAP`, `..._GOOGLE_CONTENT_SUITABILITY`, `..._GOOGLE_TOTAL_BUDGET`, `..._GOOGLE_TRACKING`, `..._GOOGLE_COUNTDOWN`, `..._META_INSTAGRAM_DSA`, `..._META_AUDIENCE_TARGETING`, the four Meta ad-choice flags, `..._META_LEAD_FORMS`, the three Meta detailed-targeting flags, `..._TWITTER_CREATE` and `..._HUBSPOT_UTM` default **OFF**. `..._HUBSPOT_UTM` additionally requires a
  HubSpot connection to exist for the project (or the LF system row) before it does anything but
  turn one error into another. The ordering rules below
  are about the create pipeline only; each of the flags outside the enable order carries its own note in `values.yaml`.

**This is a deploy constraint, not a merge one.** All four of the create-pipeline flags now
default to `"true"` in this chart, and nothing in CI staggers them — a single rollout of this chart turns them all on at once, which
is the failure mode each ordering note below exists to prevent. Stage it with per-release value
overrides: deploy with the not-yet-due flags overridden `""`, let each converge, then drop its
override.

They could not share a rollout. `createCampaigns` gates on all three together, so during a mixed
deployment a brief save can land on a BRIEFS-off pod and answer `enabled: false` with no persisted
brief id, while the create that follows lands on a pod where all three are on. That create is
refused terminally — `createCampaigns` returns `enabled: true` with _"its brief has not been saved
yet"_ rather than falling through to the legacy creator, so the user gets a dead end rather than a
working campaign.

`..._STATUS_TOGGLE` ships BEFORE `..._CREATE`, as its own rollout, and must be allowed to converge
first. It cannot be **misrouted** during an overlap the way the others can: routing runs a
campaign-id **shape** check before and independently of the flag, and the two id spaces are
disjoint — campaign-service keys campaigns by UUID, the legacy path by the ad platform's numeric
id — so no request can be claimed by both. But that guarantee is about misrouting only; a pod
without the flag still refuses a UUID with a 400, so shipping it TOGETHER WITH `..._CREATE` would
let a new pod mint a campaign the old pods cannot pause. See the ordering discussion below.

Shipping it first is free because it is **inert** until `..._CREATE` has produced UUID-keyed
campaigns — nothing observable changes — which is precisely what makes it the safe half to roll
alone. Without it, Google Ads and LinkedIn campaigns cannot be paused at all: the legacy pause
path is a `switch` over `meta-ads`/`reddit-ads` whose `default` arm throws, and pause is the
primary cost-control lever on a mis-targeted campaign.

### Before enabling `..._CREATE`

It changes where ad credentials come from. campaign-service reads them from its own encrypted
connection tables, never from this application's `GADS_*` / `LINKEDIN_*` environment variables.
Two things must be true per project, and neither fails at deploy time — both surface per-campaign
at dispatch:

- **A usable credential source must resolve.** Either works: a live project connection, in which
  case the spend lands on the project's own ad account; or the LF system-account fallback, in
  which case **the spend lands on the LF's**. A project connection is therefore not mandatory for
  the dispatch to succeed — it decides who is billed.
- **The project must not have DISCONNECTED.** This is the case that actually fails closed. A
  soft-deleted row is a statement, not an absence, so the fallback is refused rather than used.

One behaviour does change today: with JOBS on, a poll for a UUID job id requires `?project=` and
is refused with a 400 without it. The LFX One client always sends it, so in-product polling is
unaffected; a direct API caller or a saved script may not.

Every cutover flag in the table above is ON for `true`, `1`, `yes`, or `on` — trimmed and matched
case-insensitively, so `"True"` and `" on "` also enable it. Every other value is OFF, including
unset, empty, `0`, `false`, and any misspelling. Do not read "only `true` works" into that: an
operator setting `yes` and expecting it to be ignored would route production traffic at
campaign-service. The default-deny half is the deliberate part — a typo like `flase` is invisible
in a values.yaml diff, so an unrecognised value has to fail towards the legacy path.

**That fallback is only SAFE for the create-pipeline flags.** For `..._HUBSPOT_UTM` and
`..._KEYWORD_ACTIONS` the legacy path is already broken — both call credentials that have moved
into campaign-service's encrypted connection store, so a typo there fails towards a path that
does not work at all rather than towards the previous behaviour. Default-deny is still the right
choice (a silent wrong-value ROUTE would be worse), but do not read it as "a misspelling is
harmless" for those two.

`LFX_CUTOVER_CAMPAIGN_SERVICE_DEMAND_GEN` is a CAPABILITY flag, not a routing one, and that is
why it is separate from the create-pipeline flags. They ask "should this go through
campaign-service?"; it
asks "does the campaign-service we are actually talking to understand `googleAdsConfig.channel`?"
Those can be out of step, because the two services deploy independently.

Turning it on against a campaign-service that predates LFXV2-3257 is the failure it exists to
prevent, and that failure is SILENT. Go's JSON decoder ignores unknown keys, so an older service
drops `channel` and builds its default SEARCH campaign instead: real budget, no keywords, and by
its own documentation it "can never serve". Nothing errors — the job reports success, and the
wrong campaign is discovered later in Google Ads with money already spent.

There is no version probe because campaign-service exposes no version endpoint, and inferring
support from a successful create is exactly the ambiguity that makes this dangerous. So the order
is: deploy campaign-service with LFXV2-3257, confirm it, then set this. Left off, a Demand Gen
create is refused with a message telling the user to select Search instead.

`LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_CHANNELS` is the same kind of flag, asking the same question
about a later campaign-service: does the deployed service know the `performance-max`, `video` and
`display` channel values? The remedy is the same — deploy the service, confirm it, then set this —
but the failure it guards against is not one symptom, it is two, and which one an operator sees
depends on how old the deployed service is:

- **Older than LFXV2-3257** — no `channel` field exists, so the silent-Search failure described
  above applies in full: a Search campaign is created with real budget and the job reports success.
- **LFXV2-3257 or later** — the field exists, and a value it does not recognise is refused by name
  (`unsupported channel "performance-max"`) before Google is contacted. The job fails loudly;
  nothing is created and nothing is charged.

The flag default-denies both, because nothing on the LFX One side can distinguish them: there is no
version endpoint, and a successful create proves nothing about which channel it created. Left off, a
create for one of those channels is refused with a message naming the channel and telling the user
to ask an administrator.

It is deliberately NOT folded into `..._DEMAND_GEN`. A deployment running LFXV2-3257 has had
Demand Gen for months with that flag on; widening it would turn these three on everywhere Demand
Gen already is, which is the guess the mechanism exists to avoid.

`LFX_CUTOVER_CAMPAIGN_SERVICE_BIDDING` is a third capability flag of the same kind (#3299): does the
deployed campaign-service understand the per-platform `bidding` object of
[campaign-service #332](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/332)? An
older service drops the key and creates every campaign on automatic bidding, so a Manual max CPC bid
would be lost while the job reports success. It also needs the create pipeline on, because the
legacy creator never reads `bidding`. Off (the default), the Bidding control is hidden and a create
request carrying `bidding` is refused with a 400. On, the form sends `bidding` on every LinkedIn,
Meta, Microsoft Ads and Reddit config — `{"strategy":"automatic"}` unless the operator picks Manual.

`LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_ASSETS` is a fourth (decision D3): does the deployed
campaign-service have creative-asset URL signing configured — `CREATIVE_ASSET_URL_SIGNING_KEY` and
an https `CREATIVE_ASSET_PUBLIC_BASE_URL` (LFXV2-2665)? Reddit only fetches a promoted-post image from
a public URL, and a short-lived signed URL is how an uploaded asset becomes one; without signing,
campaign-service refuses every `redditConfig.imageAssetId` with a 400. It also needs the create
pipeline on, because the legacy creator never reads `imageAssetId`. Off (the default), the Reddit
section offers only the pasted image URL and a create request carrying `imageAssetId` is refused
with a 400. On, the section also offers a PNG/JPEG upload (up to 10 MB), stored against the brief
and sent as `imageAssetId` in place of `imageUrl`.

`LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_ASSETS` is a fifth, and asserts something different from its
Reddit sibling: does the deployed campaign-service resolve **Google** creative asset ids? It is
**not** about URL signing — Google's dispatch path reads the stored bytes and POSTs them to the
Google Ads `assets:mutate` endpoint, so no URL ever leaves campaign-service. Every release from
v1.0.21 resolves them ([campaign-service #394](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/394)),
so it is **on** in this chart, like the Meta flag; turn it off only for a deployment pinned to an older
campaign-service, which cannot decode an asset entry and would fail the Google create. It needs the
create pipeline on for the same reason the Reddit flag does. On, each Google creative image slot
(Demand Gen, Performance Max and Display) offers the brief's library: upload a PNG/JPEG into it, or
pick a stored image that fits the slot's aspect ratio and minimum size. A pick is sent as an
`{ "imageAssetId": "<id>" }` entry in the slot's own array, beside any pasted image URLs. Off, the
library controls are hidden, Create is blocked while a stored image is still held, and a create
request carrying a Google `imageAssetId` is refused with a 400. The two are siblings rather than one
flag so either platform's asset support can ship without the other: the shared upload route accepts
a request on **any** asset flag's authority, and the brief's asset list, get, plan and delete routes
are gated on `LFX_CUTOVER_CAMPAIGN_SERVICE_BRIEFS` alone, so a deployment can always read and prune
the library it already holds.

`LFX_CUTOVER_CAMPAIGN_SERVICE_META_ASSETS` is a sixth, of the Google kind: it asserts that the
deployed campaign-service resolves **Meta** creative asset ids, which every release from v1.0.21
does, and nothing about URL signing, since Meta's dispatch path uploads the stored bytes to the ad
account's image library. It is **on** in this chart, like the Google flag, because nothing has to be
configured on campaign-service first. Off, the Meta section offers only the pasted image URL and a create request
carrying a Meta `imageAssetId` is refused with a 400. The upload route accepts a request on any of
any asset flag's authority.

`LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_ASSETS` is a seventh, of the Meta kind: it asserts that the
deployed campaign-service resolves **LinkedIn** creative asset ids, which every release from
v1.0.21 does, uploading the stored bytes through LinkedIn's Images API as each dark post's
thumbnail. It is **on** in this chart for the same reason as the Meta flag. Off, the LinkedIn
section offers no image at all (LinkedIn takes no image URL) and a create request carrying a
LinkedIn `imageAssetId` is refused with a 400. The upload route accepts a request on any asset
flag's authority.

`LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_ACCOUNT_SELECTION` is of the Bidding kind: does the deployed
campaign-service answer `GET /projects/{projectId}/linkedin-ads/create-account` and accept
`linkedInConfig.adAccountId` as a selector
([campaign-service #581](https://github.com/linuxfoundation/lfx-v2-campaign-service/issues/581),
v1.0.37)? A choice is offered only where that deployment's own `LINKEDIN_ADS_ACCOUNT_SELECTION_ENABLED`
is on and grants are installed, and only to a caller holding `global_marketing_ops` on the project. Off
(the default), `adAccountId` is dropped as before and the LinkedIn section shows a read-only line. On, the
default account is still never sent as an id, because campaign-service refuses any `adAccountId` from a
caller without `global_marketing_ops` while its selection is on.

`LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_CALL_TO_ACTION` is of the Bidding kind too (campaign-service v1.0.38 with
`LINKEDIN_ADS_CALL_TO_ACTION_ENABLED` on). Off (the default), the create route refuses
`linkedInConfig.variants[i].callToAction` with a 400. A variant's ad name and description need only the create
pipeline, since campaign-service takes them unflagged and the legacy creator ignores them. The Implement tab inputs
follow in a later change; until then this opens the server half only.

`LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_TEXT_ADS` is of the Bidding kind too (campaign-service v1.0.38 with
`LINKEDIN_ADS_TEXT_ADS_ENABLED` on), and needs `LFX_CUTOVER_CAMPAIGN_SERVICE_BIDDING` on as well, since a text create
must carry a manual bid. Off (the default), the create route refuses `linkedInConfig.format: "text"` with a 400, since
the legacy creator would make a single-image campaign instead. The Implement tab's Text Ads editor
follows in a later change; until then this opens the server half only.

`LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_VIDEO` is of the Bidding kind too (campaign-service v1.0.38 with
`LINKEDIN_ADS_VIDEO_ENABLED` on), and needs `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_ASSETS` on as well, since the video is
an asset uploaded to the brief. Off (the default), the create route refuses `linkedInConfig.variants[i].videoAssetId`
with a 400, since the legacy creator would make an image campaign instead. The MP4 upload and the Implement tab's video
input follow in later changes; until then this opens the server half only.

`LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_TARGET_COST` is of the Bidding kind too (campaign-service with
`LINKEDIN_ADS_TARGET_COST_ENABLED` on), and needs `LFX_CUTOVER_CAMPAIGN_SERVICE_BIDDING` on as well, since the target
travels inside `bidding`. Off (the default), the create route refuses `linkedInConfig.bidding.targetAmount` with a 400,
since the legacy creator would create the campaign with no target. Keep it off until campaign-service's paused
target-cost probe has passed. The Implement tab's target cost input follows in a later change; until then this opens the
server half only.

`LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_TARGETING` is of the Bidding kind too (campaign-service with
`LINKEDIN_ADS_TARGETING_ENABLED` on). Off (the default), the create route refuses `linkedInConfig.targeting` with a 400,
since the legacy creator would target the profile instead. Keep it off until campaign-service's paused-campaign probe
(linuxfoundation/lfx-v2-campaign-service#585) passes. The Implement tab's targeting editor follows in a later change.

`LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_CONVERSIONS` is of the Bidding kind too (campaign-service with
`LINKEDIN_ADS_CONVERSIONS_ENABLED` on). Off (the default), the create route refuses `linkedInConfig.objective` and
`linkedInConfig.conversions` with a 400, since the legacy creator ignores both, and `GET /api/campaigns/linkedin/conversions`
answers 404. Keep it off until campaign-service's flag is on and probed. The Implement tab's objective and conversion
picker follows in a later change.

`LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_LEAD_GEN` is of the Bidding kind too (campaign-service with
`LINKEDIN_ADS_LEAD_GEN_ENABLED` on). Off (the default), the create route refuses `linkedInConfig.objective`
`"lead_generation"`, `linkedInConfig.leadGenForm` and `linkedInConfig.leadGenCallToAction` with a 400, since the legacy
creator ignores them, and `GET /api/campaigns/linkedin/lead-forms` answers 404. Keep it off until campaign-service's flag
is on and its paused lead gen probe (linuxfoundation/lfx-v2-campaign-service#681) has passed. With it on, the Implement
tab offers "Lead generation (LinkedIn form)" as a LinkedIn objective, with the form picker and a button select.

`LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_CAROUSEL` is of the Bidding kind too (campaign-service v1.0.44 with
`LINKEDIN_ADS_CAROUSEL_ENABLED` on), and needs `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_ASSETS` on as well, since each card
image is an asset stored for the brief. Off (the default), the create route refuses `linkedInConfig.format: "carousel"`,
`linkedInConfig.carouselCards` and `linkedInConfig.carouselIntroText` with a 400, since the legacy creator would make a
single-image campaign instead. Keep it off until campaign-service's paused carousel probe has passed. With it on, the
Implement tab offers "Carousel" as a LinkedIn ad format, with a card editor that picks square images from the brief's
library.

`LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_DOCUMENT` is of the Bidding kind too (campaign-service v1.0.44 with
`LINKEDIN_ADS_DOCUMENT_ENABLED` on), and needs `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_ASSETS` on as well, since the PDF
is an asset stored for the brief. Off (the default), the create route refuses `linkedInConfig.format: "document"`,
`linkedInConfig.documentAssetId`, `linkedInConfig.documentTitle` and `linkedInConfig.documentIntroText` with a 400, since
the legacy creator would make a single-image campaign instead, and the creative-asset upload refuses a PDF (415) without
reading it. On, it takes a PDF of at most 30 MiB; images keep their 10 MiB limit. Keep it off until campaign-service's
paused document probe has passed. With it on, the Implement tab offers "Document" as a LinkedIn ad format: a PDF picked
from (or uploaded to) the brief's library, a title and intro text, as an engagement ad or a gated lead generation ad.

`LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_BOOST` is of the Bidding kind too (a campaign-service release carrying #673, after
v1.0.44, with `LINKEDIN_ADS_BOOST_POST_ENABLED` on). Off (the default), the create route refuses
`linkedInConfig.format: "boost"` and `linkedInConfig.boostPost` with a 400, since the legacy creator would make a
single-image campaign instead. Keep it off until campaign-service's paused boost probe has passed. The Implement tab's
boost input follows in a later change; until then this opens the server half only.

`LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_DELIVERY_OPTIONS` is of the Bidding kind too (campaign-service v1.0.44 with
`LINKEDIN_ADS_DELIVERY_OPTIONS_ENABLED` on). Off (the default), the create route refuses
`linkedInConfig.audienceExpansionEnabled` and `linkedInConfig.offsiteDeliveryEnabled` with a 400, `false` included,
since campaign-service refuses either while its own flag is off. On, the Implement tab offers both as checkboxes under
the LinkedIn bidding choice, off by default; a create sends only an option that is on.

`LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_CREATIVE_ROTATION` is of the Bidding kind too (a campaign-service release carrying
campaign-service #968 with `LINKEDIN_ADS_CREATIVE_ROTATION_ENABLED` on). Off (the default), the create route refuses
`linkedInConfig.creativeSelection` with a 400, since campaign-service refuses it while its own flag is off. On, the
Implement tab offers the creative rotation under the LinkedIn delivery options; a create sends it only once chosen.

`LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_EXTRA_TARGETING_FACETS` is of the Bidding kind too (a campaign-service release
carrying campaign-service #975 with `LINKEDIN_ADS_EXTRA_TARGETING_FACETS_ENABLED` on). Off (the default), the create
route refuses `ageRanges`, `genders` and `yearsOfExperienceRanges` in `linkedInConfig.targeting` with a 400, since
campaign-service refuses them while its own flag is off. On, the Implement tab's custom targeting offers them as fixed
lists; the live targeting update never does.

`LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_TRAFFIC_MANUAL_BID` is of the Bidding kind too (a campaign-service release
carrying #676 with `LINKEDIN_ADS_TRAFFIC_MANUAL_BID_ENABLED` on). Off (the default), the create route refuses
`linkedInConfig.objective: "traffic"` with a manual bid with a 400, as before, and the Implement tab holds Create on that
pair. On, the pair is sent and the bidding control says Manual creates a website-visits campaign. Keep it off until
campaign-service's paused probe has passed.

`LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_SCHEDULE_UPDATE` follows campaign-service's `LINKEDIN_ADS_SCHEDULE_UPDATE_ENABLED`
(v1.0.72+). Off (the default), `PATCH /api/campaigns/:campaignId/schedule` answers 404 and the Optimize tab hides
**Change end date**. On, LinkedIn rows offer it. Turn campaign-service's flag on first: with only this one on, every change
is refused with campaign-service's 400 naming its flag.

`LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_SCHEDULE_UPDATE` follows campaign-service's `REDDIT_SCHEDULE_UPDATE_ENABLED` (a
release carrying #903). Off (the default), `PATCH /api/campaigns/:campaignId/schedule` answers 404 for a Reddit change
and Reddit rows on the Optimize tab hide **Change end date**. On, Reddit rows offer it, labelled for Reddit's rule that a
campaign stops at 00:00 UTC of its end date. Turn campaign-service's flag on first: with only this one on, every Reddit
change is refused with campaign-service's 400 naming its flag.

`LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_SCHEDULE_UPDATE` follows campaign-service's `GOOGLE_ADS_SCHEDULE_UPDATE_ENABLED` (a
release carrying #925). Off (the default), `PATCH /api/campaigns/:campaignId/schedule` answers 404 for a Google Ads change
and Google Ads rows on the Optimize tab hide **Change end date**. On, Google Ads rows offer it with an optional new start
date, both in the ad account's time zone; campaign-service refuses a new start once the campaign has started. Turn
campaign-service's flag on first: with only this one on, every Google Ads change is refused with campaign-service's 400
naming its flag.

`LFX_CUTOVER_CAMPAIGN_SERVICE_META_SCHEDULE_UPDATE` follows campaign-service's `META_SCHEDULE_UPDATE_ENABLED` (a release
carrying #979). Off (the default), `PATCH /api/campaigns/:campaignId/schedule` answers 404 for a Meta change and Meta rows
on the Optimize tab hide **Change end date**. On, Meta rows offer it: the ad sets campaign-service created run through the
end of the end date in UTC. Turn campaign-service's flag on first: with only this one on, every Meta change is refused with
campaign-service's 400 naming its flag.

`LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_TARGETING_UPDATE` follows campaign-service's `REDDIT_TARGETING_UPDATE_ENABLED` (a
release carrying #909 and #912). Off (the default), `GET` and `PATCH /api/campaigns/:campaignId/targeting` answer 404
for a Reddit request and Reddit rows on the Optimize tab hide **Change targeting**. On, Reddit rows offer it. It is
independent of `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_TARGETING`: neither flag opens the other platform's rows. Turn
campaign-service's flag on first: with only this one on, every Reddit read and change is refused with
campaign-service's 400 naming its flag.

`LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_KEYWORD_ADD` follows campaign-service's `REDDIT_KEYWORD_ADD_ENABLED` (a release
carrying #891, with `REDDIT_KEYWORD_TARGETING_WRITES_ENABLED` also on). Off (the default), `POST
/api/campaigns/:campaignId/keyword-targeting/additions` answers 404 and the Optimize tab hides **Add keywords**. On, a
Reddit row's keyword-targeting panel offers it. Turn campaign-service's flags on first and pass a paused staging probe.

`LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_KEYWORD_ADD` follows campaign-service's `GOOGLE_ADS_KEYWORD_ADD_ENABLED` (a release
carrying #926). Off (the default), `POST /api/campaigns/:campaignId/google-keywords/additions` answers 404 and the
Optimize tab hides **Add keywords** on Google rows. On, a live Google Search row offers it. Turn campaign-service's flag
on first and pass a paused probe.

`LFX_CUTOVER_CAMPAIGN_SERVICE_META_AD_ADD` follows campaign-service's `META_AD_ADD_ENABLED` (a release carrying #1105
and #1125). Off (the default), `POST /api/campaigns/:campaignId/meta-ads` answers 404 and the Optimize tab hides **Add ad**.
On, the ad set a Meta campaign was created with offers it under **Ad sets**, **Show ads**; replacing an ad also needs
campaign-service's `META_AD_PAUSE_ENABLED`. Turn campaign-service's flags on first and pass a paused probe.

`LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_BID_STRATEGY_UPDATE` follows campaign-service's `GOOGLE_ADS_BID_STRATEGY_UPDATE_ENABLED`
(a release carrying #957). Off (the default), `GET` and `PATCH /api/campaigns/:campaignId/google-bid-strategy` answer 404
and the Optimize tab hides **Bid strategy** on Google rows. On, a Google Ads row offers it. Turn campaign-service's flag
on first and pass a paused probe covering Manual CPC and Maximize Clicks.

`LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_NEGATIVE_KEYWORD_REMOVE` follows campaign-service's
`GOOGLE_ADS_NEGATIVE_KEYWORD_REMOVE_ENABLED` (a release carrying #961). Off (the default), `GET
/api/campaigns/:campaignId/google-negatives` and its `removals` and `shared-lists` writes answer 404 and the Optimize tab
hides **Negatives** on Google rows. On, a live Google Search row offers it. Turn campaign-service's flag on first and pass
a paused probe.

`LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_ENTITY_STATUS` follows campaign-service's `REDDIT_ENTITY_STATUS_ENABLED` (a release
carrying #908 and #911). Off (the default), the Reddit entity list and its two status levers answer 404 and the Optimize
tab hides **Ad groups**. On, a live Reddit row offers it: its ad groups with their ads nested, each with Pause or Resume
behind a confirmation. Turn campaign-service's flag on first and pass a paused staging probe.

`LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_AD_CREATIVE_UPDATE` follows campaign-service's `REDDIT_AD_CREATIVE_UPDATE_ENABLED` (a
release carrying #950) and applies only while campaign-service owns the create. Off (the default),
`POST /api/campaigns/:campaignId/reddit-ads/:adId/creative` answers 404 and the **Ad groups** panel offers no **Change
creative**. On, with `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_ENTITY_STATUS` also on, each ad read from Reddit offers it: a new
image post with comments off and no display URL. A stored image instead of an image URL also needs
`LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_ASSETS`. Turn campaign-service's flag on first and pass a paused staging probe.

`LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_CONVERSION_EVENT` is of the Bidding kind too (campaign-service with
`REDDIT_CONVERSION_EVENT_ENABLED` on). Off (the default), the Implement tab hides the conversion event picker and the
create route refuses `redditConfig.conversionEvent` with a 400, since the legacy creator ignores it. Keep it off until
campaign-service's flag is on and probed.

`LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_CUSTOM_AUDIENCES` is of the Bidding kind too (campaign-service with
`REDDIT_CUSTOM_AUDIENCES_ENABLED` on). Off (the default), `GET /api/campaigns/reddit/custom-audiences` answers 404 and the
create route refuses `redditConfig.customAudienceIds` and `excludedCustomAudienceIds` with a 400, since the legacy
creator ignores them. On, both still need `global_marketing_ops` on the project, because the Reddit ad account is
shared by every foundation. Keep it off until campaign-service's flag is on and probed.

`LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_TARGETING_EXCLUSIONS` is of the Bidding kind too (campaign-service with
`REDDIT_TARGETING_EXCLUSIONS_ENABLED` on). Off (the default), the create route refuses `redditConfig.excludedSubreddits`
and `excludedGeoTargets` with a 400, since the legacy creator ignores them. Keep it off until campaign-service's flag is
on and probed. The Implement tab's exclusion lists follow in a later change; until then this opens the server half only.

`LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_SUBCOUNTRY_GEO` is of the Bidding kind too (campaign-service with
`REDDIT_SUBCOUNTRY_GEO_ENABLED` on). Off (the default), the create route refuses `redditConfig.subCountryGeoTargets`
with a 400, since the legacy creator ignores it. Keep it off until campaign-service's flag is on and probed. The
Implement tab's location entry follows in a later change; until then this opens the server half only.

`LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_PLACEMENTS` and `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_DAILY_BUDGET` are of the Bidding
kind too (campaign-service with `REDDIT_PLACEMENT_TARGETING_ENABLED` and `REDDIT_DAILY_BUDGET_ENABLED` on). Off (the
default), the create route refuses `redditConfig.placements`, `platforms` and `expandTargeting`, and
`redditConfig.budgetType`, with a 400, since the legacy creator ignores them. `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_PIXEL_LIST`
(campaign-service with `REDDIT_PIXEL_LIST_ENABLED` on) serves `GET /api/campaigns/reddit/pixels`, only to
`global_marketing_ops` on the project, and answers 404 while off. Keep each off until campaign-service's flag is on and
probed. The Implement tab's controls follow in a later change; until then these open the server half only.

`LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_AD_PER_VARIANT` is of the Bidding kind too (campaign-service with
`REDDIT_AD_PER_VARIANT_ENABLED` on), but gates no new field: creates already carry the brief's variants, so off (the
default) changes nothing. On, the create route refuses an authored-post create (`imageUrl` or `imageAssetId`, no
`postUrl`) with more than 5 variants or a blank or over-300-character headline, as campaign-service would. Note that
campaign-service's flag alone already makes one ad per variant on such a create with 2 to 5 variants. Keep this off until
campaign-service's flag is on and probed. The Implement tab's headline editor follows in a later change.

`LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_GENDER_LANGUAGE_DAYPARTING` is of the Bidding kind too (campaign-service with
`REDDIT_GENDER_LANGUAGE_DAYPARTING_ENABLED` on). Off (the default), the create route refuses `redditConfig.gender`,
`languages` and `schedule` on a Reddit create with a 400, since the legacy creator ignores them. Keep it off until
campaign-service's flag is on and probed. The Implement tab's controls follow in a later change; until then this opens
the server half only.

`LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_VIDEO` is of the Bidding kind too (campaign-service with `REDDIT_VIDEO_ENABLED`
on), and needs `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_ASSETS` on as well, since Reddit fetches the video and its thumbnail
from the same signed URLs as a stored image. Off (the default), the create route refuses `redditConfig.videoAssetId` and
`thumbnailAssetId` with a 400, since the legacy creator ignores them. On, the creative-asset upload also takes an MP4,
and the create route refuses what campaign-service would: a thumbnail without a video or a video without one, a video
beside a post URL or an image, a video with 2 or more variants while `..._REDDIT_AD_PER_VARIANT` is on, an id that is
not a UUID, or the same id twice. Keep it off until
campaign-service's flag is on and probed. The Implement tab's video upload follows in a later change.

`LFX_CUTOVER_CAMPAIGN_SERVICE_META_AUDIENCE_TARGETING` is of the Bidding kind too: does the deployed
campaign-service accept `metaConfig.targeting` and answer `GET /projects/{projectId}/meta-ads/custom-audiences`
([campaign-service #550](https://github.com/linuxfoundation/lfx-v2-campaign-service/issues/550), v1.0.37)
with its own `META_AUDIENCE_TARGETING_ENABLED` on? Off (the default), the Meta section shows no audience
targeting and the create route refuses a `targeting` block with a 400, so a tab opened while the flag
was on must reload. On, every campaign manager may set age, gender and
Advantage+ audience; custom audiences are offered, and accepted, only from a caller holding
`global_marketing_ops` on the project (403 otherwise, 503 when that cannot be checked).

`LFX_CUTOVER_CAMPAIGN_SERVICE_META_CALL_TO_ACTION`, `..._META_CONVERSION_EVENT` and `..._META_OPTIMIZATION_GOAL`
are of the Bidding kind too, one per `metaConfig` field (campaign-service v1.0.38, each with its own
`META_*_ENABLED` on). Off (the default), the Meta section hides that dropdown and the create route refuses the
field with a 400. On, the dropdown is offered to every campaign manager where its objective fits, and its
"Not set" option sends nothing, so campaign-service's default applies.
`..._META_ATTRIBUTION_SETTING` is the same kind for `metaConfig.attributionSetting` on a `conversions` campaign,
but needs campaign-service with `META_ATTRIBUTION_SETTING_ENABLED` on (lfx-v2-campaign-service#964); "Not set"
keeps Meta's default window.

`LFX_CUTOVER_CAMPAIGN_SERVICE_META_LEAD_FORMS` is of the Bidding kind too (campaign-service v1.0.38 with
`META_LEAD_FORMS_ENABLED` on). Off (the default), the `leads` objective stays hidden, the lead form read answers
404 and the create route refuses `metaConfig.leadFormId` with a 400. On, the lead form read answers and the
create route accepts `metaConfig.leadFormId`, only from a caller holding `global_marketing_ops` on the project
(403 otherwise, 503 when that cannot be checked). The Implement tab offers `leads` with a form picker once the
UI change lands; until then the flag opens the server half only.

The three Meta detailed-targeting flags (`..._META_INTEREST_TARGETING`, `..._META_BEHAVIOR_TARGETING`,
`..._META_LOCALE_TARGETING`) are of the Bidding kind too (campaign-service v1.0.37 with the matching
`META_*_TARGETING_ENABLED` on, and `META_TARGETING_SEARCH_ENABLED` for the search). Off (the default), the create
route refuses `metaConfig.targeting.interests`, `behaviors`/`workPositions` or `locales` with a 400, and the
targeting search answers 404 for a kind whose own flag is off (`type=interest` on the interest flag,
`type=behavior` and `type=work_position` on the behavior flag, `type=locale` on the locale flag, which needs
campaign-service v1.0.44). A block with only these fields no longer needs `..._META_AUDIENCE_TARGETING`, as in
campaign-service. The Implement tab offers the interests, behaviors and job titles picker (#6125); languages follow in
a later change.

The two Meta device and operating-system flags (`..._META_DEVICE_TARGETING`, `..._META_OS_TARGETING`) are of the
Bidding kind too (campaign-service v1.0.37 with `META_DEVICE_TARGETING_ENABLED` or `META_OS_TARGETING_ENABLED` on). Off
(the default), the create route refuses `metaConfig.targeting.devicePlatforms` or `userOs` with a 400. Like the
detailed fields, a block with only these needs no `..._META_AUDIENCE_TARGETING`. The Implement tab controls follow in a
later change; until then the flags open the server half only.

The Meta region and city flag (`..._META_REGION_TARGETING`) is of the Bidding kind too (campaign-service v1.0.44 with
`META_REGION_TARGETING_ENABLED` on, and `META_TARGETING_SEARCH_ENABLED` for the search; linuxfoundation/lfx-v2-campaign-service#671).
Off (the default), the create route refuses `metaConfig.targeting.regions` or `cities` with a 400, and the targeting
search answers 404 for `type=location`. Like the detailed fields, a block with only these needs no
`..._META_AUDIENCE_TARGETING`. campaign-service checks each location's eligibility with Meta when the job runs (its
country, an overlap with `geoTargets`, a city inside a listed region), before anything is created. The Implement tab
pickers for languages, regions and cities follow in a later change; until then the flag opens the server half only.

The two Meta delivery flags (`..._META_AD_SCHEDULE`, `..._META_FREQUENCY_CAP`) are of the Bidding kind too
(campaign-service v1.0.37 with `META_AD_SCHEDULE_ENABLED` or `META_FREQUENCY_CAP_ENABLED` on). Off (the default), the
create route refuses `metaConfig.adSchedule` or `metaConfig.frequencyCap` with a 400, and either under another spelling
of its key whatever the flag. The Implement tab controls follow in a later change; until then the flags open the
server half only.

The Meta carousel flag (`..._META_CAROUSEL`) is of the Bidding kind too (campaign-service v1.0.44 with
`META_CAROUSEL_ENABLED` on; linuxfoundation/lfx-v2-campaign-service#550 gap 10). Off (the default), the create route
refuses any `metaConfig.format` but single with a 400, and the key under another spelling whatever the flag. On, it
holds a carousel to campaign-service's rules first: no lead form (unless `..._META_LEAD_FORM_MEDIA`, #8102, is on), 2 to 10 variants, variant 1's primary text as the one
message, and on every card an image and no video, unless `..._META_CAROUSEL_VIDEO` (#8101) is on.

The Meta video flag (`..._META_VIDEO`) is of the Bidding kind too (campaign-service v1.0.38 or later with
`META_VIDEO_ENABLED` on; linuxfoundation/lfx-v2-campaign-service#550 gap 9, #653), and needs `LFX_CUTOVER_CAMPAIGN_SERVICE_META_ASSETS` on as well,
since the video is a stored asset. Off (the default), a create that selects Meta is refused with a 400 for
`metaConfig.variants[].videoAssetId`, and one that does not select Meta never forwards it. On a create that selects Meta,
the key under another spelling inside a variant is refused whatever the flag. On, the creative-asset upload also takes an MP4, and the
create route refuses what campaign-service would: an id that is not a UUID, a video beside an image on its variant
(but for a stored thumbnail where `..._META_VIDEO_THUMBNAIL`, #8099, is on), and a video on a create with a lead form, unless
`..._META_LEAD_FORM_MEDIA` is on (a video carousel card is the carousel flag's refusal). campaign-service waits at
most 60 s for Meta to process the video during the create, so keep this off until campaign-service's flag is on and its
paused staging probe has timed a real 20 to 30 MiB MP4. The Implement tab's video upload follows in a later change.

`LFX_CUTOVER_CAMPAIGN_SERVICE_MICROSOFT_ASSETS` is an eighth, of the Meta kind: it asserts that the
deployed campaign-service resolves **Microsoft** creative asset ids, which every release from
v1.0.21 does, uploading the stored bytes to the ad account's media library and attaching them to
the campaign as an image ad extension. It is **on** in this chart for the same reason as the Meta
flag. Off, the Microsoft section offers no image and a create request carrying
`microsoftConfig.imageAssetId` is refused with a 400. The upload route accepts a request on any
asset flag's authority.

`LFX_CUTOVER_CAMPAIGN_SERVICE_MICROSOFT_SCHEDULE` is a ninth, of the Bidding kind: does the
deployed campaign-service understand `microsoftConfig.startDate` / `endDate` from
[campaign-service #409](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/409)? It
**must stay off until #409 is released and deployed**: v1.0.21 drops both keys and creates the
campaign with no flight while the job reports success. It also needs the create pipeline on, because
the legacy creator never reads Microsoft dates. Off (the default), the form sends no Microsoft dates
and keeps its "ignores the flight dates" warning, and a create request carrying either key is
refused with a 400. On, the form sends the flight dates on `microsoftConfig` exactly as it does on
`metaConfig`.

`LFX_CUTOVER_CAMPAIGN_SERVICE_META_INSTAGRAM_DSA` is another of the Bidding kind: does the deployed
campaign-service enforce the Meta launch-readiness rules from
[campaign-service #414](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/414)? That
release refuses with a 400 an EU-targeted Meta create without both `dsaBeneficiary` and `dsaPayor`,
a one-sided pair, and a non-numeric `instagramUserId`. Keep it **off until #414 is released and
deployed**, and keep the create pipeline on. Off (the default), the Meta section shows none of the
three inputs and a create request carrying any of the keys is refused with a 400. On, the form asks
for the Instagram account id when an Instagram placement is enabled and for both disclosures when an
EU or EEA country is targeted, and Create stays blocked until they are valid.

`LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_GEO_SEARCH` is a tenth, of the same kind: does the deployed
campaign-service have `GET /projects/{project_id}/google-ads/geo-targets` from
[campaign-service #411](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/411)? It
**must stay off until #411 is released and deployed**: an older campaign-service has no suggest route,
so every search would fail. It also needs the create pipeline on, because postal-code ids reach a
campaign on that road only. Off (the default), the Implement tab asks for a typed geo target constant
id and the search route answers 404. On, the operator searches by postal code or place name and picks
a result; its id is sent in `googleAdsConfig.geoTargets` exactly as a typed one is.

`LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_GEO_TARGET_TYPE` is of the same kind: is the deployed campaign-service
a release that includes [campaign-service #700](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/700),
which accepts `googleAdsConfig.geoTargetType` (not yet released after v1.0.46)? Keep it **off
until that release is deployed**, and keep the create pipeline on. Off (the default), the Implement tab offers no
choice, every Google campaign targets people in or regularly in its locations (presence), and a create
request carrying `geoTargetType` is refused with a 400. On, the operator may pick "Presence or interest",
which also reaches people searching for or interested in those locations, on every Google channel.

`LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_COUNTDOWN` is of the same kind: is the deployed campaign-service a release
that includes [campaign-service #916](https://github.com/linuxfoundation/lfx-v2-campaign-service/issues/916), with its
own `GOOGLE_ADS_COUNTDOWN_ENABLED` set to `"true"`? That upstream flag goes on only after the Google Ads `validateOnly`
probe in [campaign-service #923](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/923) passes. Keep this
one **off until both are true**, and keep the create pipeline on. Off (the default), the Implement tab offers no countdown toggle and a create request carrying
`headlineCountdown` is refused with a 400. On, a Search create can add one headline that counts down to the event.

`LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_DEMAND_GEN_CHANNELS` is of the same kind: is the deployed campaign-service a release
that includes [campaign-service #967](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/967), with
`GOOGLE_ADS_DEMAND_GEN_CHANNELS_ENABLED` on? Keep it **off until both are true**, and keep the create pipeline on. Off (the
default), the Implement tab offers no channel choice and a create request carrying `googleDemandGenChannels` is refused with a 400. On, a Demand Gen campaign may serve on the channels the operator picks.

`LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_COMBINED_AUDIENCES` is of the same kind: is the deployed campaign-service a release
that includes [campaign-service #973](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/973), with
`GOOGLE_ADS_COMBINED_AUDIENCES_ENABLED` on? Keep it **off until both are true**, and keep the create pipeline on. Off (the
default), the Implement tab offers no combined audience picker and a create request carrying `combinedAudiences` is refused with a 400. On, the LF marketing team can target existing Google combined audiences on Display.

`LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_FREQUENCY_CAP` is of the same kind: is the deployed campaign-service a release that
includes [campaign-service #920](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/920), with
`GOOGLE_ADS_FREQUENCY_CAP_ENABLED` on? Keep it **off until both are true**, and keep the create pipeline on. Off (the
default), the Implement tab offers no frequency cap and a create request carrying `googleFrequencyCap` is refused with a 400. On, a Display campaign may limit how often one person sees its ads.

`LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_CONTENT_SUITABILITY` is of the same kind: is the deployed campaign-service a
release that includes [campaign-service #970](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/970), with
`GOOGLE_ADS_CONTENT_SUITABILITY_ENABLED` on? Keep it **off until both are true**, and keep the create pipeline on. Off
(the default), the Implement tab offers no content exclusions and a create request carrying `googleExcludedContentLabels` is refused with a 400. On, a Display or Demand Gen campaign may exclude Google content labels.

`LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_TRACKING` is of the same kind: is the deployed campaign-service a release that
includes [campaign-service #960](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/960), with
`GOOGLE_ADS_TRACKING_ENABLED` on? Keep it **off until both are true**, and keep the create pipeline on. Off (the
default), the Implement tab offers no Advanced tracking and a create request carrying `googleTracking` is refused with a 400. On, a Google campaign may carry its own tracking template, final URL suffix and custom parameters.

`LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_TOTAL_BUDGET` is of the same kind: is the deployed campaign-service a release that
includes [campaign-service #958](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/958), with
`GOOGLE_ADS_TOTAL_BUDGET_ENABLED` on? Keep it **off until both are true**, and keep the create pipeline on. Off (the
default), the Implement tab offers no total budget and a create request carrying `googleLifetimeBudget` is refused with a 400. On, a Search, Performance Max or Demand Gen campaign may spend its budget as a total for the flight.

`LFX_CUTOVER_CAMPAIGN_SERVICE_TWITTER_CREATE` is an eleventh, and unlike the Bidding kind it waits on no
release: every campaign-service from v1.0.21 creates X campaigns, so **turning it on is a product
decision** to open X creation. It needs the create pipeline on, because the legacy creator has no X
path. Off (the default), X stays "Coming soon" in the Plan picker, and a create request selecting
`twitter-ads` or carrying `twitterConfig` is refused with a 400. On, X becomes selectable and the
Implement tab sends `twitterConfig` with an authored, promoted-only tweet. `twitterConfig` carries
no location targeting, so an X campaign created here can serve everywhere X serves once it is
enabled; it is created PAUSED. The upload route also admits the tweet image on this flag's authority.
The Monitor tab does not change. Adopted X rows can be paused but not resumed here; X campaigns
created here pause and resume like any other platform's.

**Video is not unlocked by this flag, or by any flag.** The Google Ads API has no call that
creates a Video campaign, so campaign-service refuses one in the first statement of
`CreateVideoCampaign`. The box is offered but disabled in the Implementation tab, and the server
refuses a `video` create whatever this value is set to — so turning this on offers Performance Max
and Display. campaign-service can adopt a Video campaign built by hand in Google Ads, but LFX One
does not expose that: there is no adoption screen here, so a Video campaign cannot be brought under
management from this product. It is now at least visible — the monitoring GAQL asks Google for every
channel type this application knows about, Video included — but visible is not managed. Setting this
flag changes none of that.

`LFX_CUTOVER_CAMPAIGN_SERVICE_STATUS_TOGGLE` moves campaign pause/resume onto campaign-service,
and what it buys is REACH rather than a different backend. The path it replaces is a `switch` over
Meta and Reddit whose default arm throws, so pause was unavailable for every other platform no
matter what the allowlist said. Since pause is the primary cost-control lever on a mis-targeted or
overspending campaign, "cannot pause Google Ads from the product" meant logging into Google Ads.

**This is now user-visible.** An earlier revision of this section said the flag enabled the server
path only and that nothing would change on screen — that was true when it was written and stopped
being true when the UI half landed (#1586). The Optimize tab propagates `statusToggleEnabled` and
calls `updateCampaignStatus`, so turning this on gives operators a working pause control for
campaign-service campaigns rather than an unreachable endpoint.

It remains inert for campaigns the legacy path created: pausing needs a campaign UUID, which only
a campaign-service create produces. So the control appears for campaigns made after `..._CREATE`
was enabled, and not retroactively for older ones.

MISROUTING during an overlapping rollout is impossible here, and it is worth saying why, because
the hazard recorded for `LFX_CUTOVER_CAMPAIGN_SERVICE_JOBS` looks identical and is not. Routing
runs a campaign-id SHAPE check BEFORE and INDEPENDENTLY of this flag. The two id spaces are
disjoint (campaign-service keys campaigns by UUID; the legacy path uses the ad platform's numeric
id), so no request can be claimed by both paths and a flag-on pod and a flag-off pod cannot
disagree about where one belongs. A flag-off pod handed a UUID refuses with a clear error instead
of answering the confident `not_found` that made the JOBS flag dangerous.

That is a narrower guarantee than "an overlapping rollout is safe", which is what an earlier
revision of this section claimed. A refusal is well-formed but it is still a failure: the pod
returns 400 from `campaign.controller.ts:1156`, and an operator who cannot pause a spending
campaign is not much comforted that the error named the right field.

**Hence the ordering.** Enable `..._STATUS_TOGGLE` first and let it converge, then enable
`..._CREATE`. This flag is INERT until CREATE has produced UUID-keyed campaigns, because a
campaign only has a UUID if campaign-service created it — so shipping it first changes nothing
observable, which is precisely what makes it the safe half to ship alone. The reverse order is
the one that costs: with CREATE on first, a new pod can mint a UUID campaign while an old pod
still refuses its pause, and with `replicaCount: 3`, an effective `maxSurge: 1` and non-sticky requests
that window lasts as long as the rollout.

`LFX_CUTOVER_CAMPAIGN_SERVICE_HUBSPOT_UTM` moves the HubSpot campaign UTM lookup and create
onto campaign-service.

**It depends on upstream endpoints that may not be deployed yet.** Both handlers call
`/projects/{id}/connection-hubspot/campaigns`, added in campaign-service PR
[linuxfoundation/lfx-v2-campaign-service#193](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/193)
(itself stacked on
[#192](https://github.com/linuxfoundation/lfx-v2-campaign-service/pull/192)). Enabling this before those merge _and_ deploy routes both handlers at a 404, which the
UI surfaces as "HubSpot lookup failed" — indistinguishable from a real HubSpot outage. Verify the
endpoints respond in the target environment before flipping it on.

**Off is not a working fallback**, as with the keyword-actions flag: the legacy path calls
`hsHeaders()`, which throws whenever `HUBSPOT_ACCESS_TOKEN` is absent — and it is, by design,
since the credential moved into campaign-service's encrypted connection store.

**Four behaviours change on both paths, including with this flag off** — a default-off deployment
of this change is not inert.

1. The legacy path **fabricated** a UTM token (`<id>-<name>`) whenever HubSpot had none, so a
   campaign with no configured token still appeared tokenised — and links tagged with that
   invented value attribute traffic to a campaign HubSpot cannot report on. **Both** paths now
   report a missing token as missing. Expect fewer apparent tokens, and expect that to be the
   correct answer. This is deliberately not gated: holding it behind a default-off flag would
   keep a known-wrong value in production.
2. The legacy search limit rose from 10 to 200 (HubSpot's per-request maximum, raised from 100
   on their side in September 2024), and both paths
   now report whether the search was **capped**. The two go together: `capped` is what suppresses
   the create offer, and at a limit of 10 nearly every search on a busy portal would report
   capped, leaving an operator unable to create anything.
3. Neither path auto-applies a UTM token when the top two candidates **tie on score**. The
   shared scorer compares normalised names, so campaigns differing only by case or whitespace
   now score the same — and `sort` is stable, so the winner would otherwise be whichever row
   HubSpot happened to return first, which says nothing about relevance. Both paths return the
   candidates for an operator to pick from instead.

4. Neither path auto-applies a **lone weak match**. A single candidate sharing one long word with
   the event name used to be applied unattended; both paths now require an exact normalised name
   match before reporting `found`, and return the candidate for the operator to pick instead.
   This is the change an operator is most likely to notice, because it shows on every lookup.

The create path writes into a **portal-wide** namespace: the campaign is visible to everyone
working in the HubSpot account the project is connected to, whatever project scoped the request,
and it performs no duplicate check. Not necessarily the LF's own account — HubSpot connections
are stored per project with their own token and `portal_id`, and campaign-service refuses the LF
system fallback for HubSpot. The UI searches and warns first.

`LFX_CUTOVER_CAMPAIGN_SERVICE_KEYWORD_ACTIONS` moves keyword pause/remove onto
campaign-service. It is separate from the reads flag above because it MUTATES live paid
campaigns, and a REMOVE is irreversible — Google cannot re-enable a removed criterion, only
create a new one with a new id.

**Off is not a working fallback here.** The legacy path calls `getGadsClient()`, which throws
whenever the `GADS_*` variables are absent — and they were deactivated deliberately. With this
off, keyword actions do not work at all. This flag is what makes them work, not what changes which
backend serves them.

The granularity of failure changes when it is on. The legacy path issued one Google call per
keyword, so each succeeded or failed alone. campaign-service takes one atomic batch per
campaign, so a request spanning several campaigns is atomic per campaign and not overall: one
campaign's keywords can pause while another's do not. Every keyword is still reported
individually, and a campaign-level failure marks all of that campaign's keywords failed rather
than leaving anyone to work out which half applied.

The BFF resolves each campaign and issues one call per campaign rather than one bulk call,
because campaign-service's `api-catalog.md` rule 5 forbids a bulk cross-campaign mutation
endpoint — each call is one permission-evaluated target.

`LFX_CUTOVER_CAMPAIGN_SERVICE_INSIGHTS` moves the Google Ads keyword and audience reads onto
campaign-service, and it is the one flag on this list that CHANGES THE NUMBERS rather than only
the backend serving them.

The BFF's own queries carry no campaign filter, so they report the whole shared Google Ads
customer — every foundation's keywords and demographics, shown to whichever project is on screen.
Campaign-service scopes the same reads to the project's own campaigns. Enabling this therefore
makes the tables SMALLER, and the rows it drops are other foundations' spend. Announce it before
flipping it: "the dashboard lost half its keywords" is a plausible-sounding bug report, and the
smaller number is the correct one.

A project with no campaign-service campaigns reads empty rather than falling back to the
account-wide query — the fallback would be the cross-tenant leak this flag closes.

It has no ordering dependency on the other flags, and unlike `STATUS_TOGGLE` nothing is stranded
by disabling it: both routes are reads with no persisted state and no UUID-keyed id space. But
"off" only WORKS where the `GADS_*` variables are still live — where they were deactivated the
legacy arm calls `getGadsClient()`, which throws, so flipping back breaks the keywords and
audience reads rather than restoring them. It does not cover keyword actions
(pause/remove): those have their own flag, `LFX_CUTOVER_CAMPAIGN_SERVICE_KEYWORD_ACTIONS`,
documented above — enabling this one leaves them wherever that flag puts them.

`LFX_CUTOVER_CAMPAIGN_SERVICE_BRIEFS` gates both halves of brief persistence: the write
(`POST /api/campaigns/brief/persist`, called when a user approves a brief and moves to the
Implementation tab) and the READ-BACK (`GET /api/campaigns/brief` and the Planning tab's restore
offer). With it off both answer "off" and call nothing; the brief stays where it has always
lived, in the browser tab, and is lost on reload.

Read and write share one flag deliberately — a pod that read while the write flag was off would
report an empty brief for one sitting in front of the user.

Because the read exists, an overlapping rollout is no longer free. Requests are not sticky, so a
lookup can land flag-off (brief not offered, user regenerates) while the following save lands
flag-on (finds the row, refuses as `unowned-brief-exists`). Confusing, but safe — nothing is
overwritten in either direction. Prefer a no-overlap rollout when flipping this flag; see
`values.yaml` for the detail.

Turning it off after it has been on leaves already-saved briefs untouched; they simply stop being
offered.

`..._BRIEFS` and `..._JOBS` are independent of each other and gate different endpoints: setting
`..._BRIEFS` does not route job polling anywhere new, and setting `..._JOBS` does not persist
anything.

**`..._CREATE` is not independent — it requires BOTH of the others.** `createCampaigns` gates on
all three together, so with either prerequisite off it reports disabled and every create silently
stays on the legacy path. Enabling CREATE alone, or CREATE+BRIEFS without JOBS, does nothing at
all.

- BRIEFS, because the create route is `/projects/{slug}/briefs/{brief_id}/campaigns` — there is no
  create-without-a-brief path, so without it there is no brief id to create from.
- JOBS, because a campaign-service create returns a job the client must then POLL.

### Rollout ordering (this order matters)

The chart defaults all four to `"true"`, so a single `helm upgrade` from these values turns them
on together — which is exactly what the ordering below forbids. Stage the rollout by overriding
the not-yet-due flags off for each release, e.g.

```bash
# release 1 — JOBS only
helm upgrade ... \
  --set environment.LFX_CUTOVER_CAMPAIGN_SERVICE_BRIEFS.value="" \
  --set environment.LFX_CUTOVER_CAMPAIGN_SERVICE_STATUS_TOGGLE.value="" \
  --set environment.LFX_CUTOVER_CAMPAIGN_SERVICE_CREATE.value=""
```

then drop one override per release, confirming every pod has rolled before the next.

1. Turn **JOBS** on first and leave it on.
2. Then **BRIEFS**.
3. Then **STATUS_TOGGLE**, and let it converge before the next step. It is inert until CREATE
   exists, so this step changes nothing observable — that is what makes it safe to roll alone,
   and enabling it _after_ CREATE is the ordering that opens a window where a new pod mints a
   UUID campaign an old pod refuses to pause.
4. Then **CREATE**.

To roll back, turn **CREATE** off first, and keep **JOBS** on until every outstanding UUID job has
drained.

**It is not a clean reverse, because `..._STATUS_TOGGLE` does not come off with the rest.** Turning
CREATE off stops NEW UUID campaigns; it does nothing about the ones that already exist, and a UUID
is permanent. `campaign.controller.ts` refuses a pause for any UUID while the flag is off, so
disabling it removes the primary cost-control lever from campaigns that may still be spending.
JOBS has a drain condition — outstanding polls finish — and this one does not: keep it enabled for
as long as any campaign-service campaign can still spend, independently of the JOBS decision.

The reason is the id-shape backstop. A poll reaches campaign-service only when the job id is a
UUID, which is the shape campaign-service mints; the legacy path mints `job_<epoch>_<rand>`. A pod
with JOBS **off** does not apply that check and sends the poll to its in-process map, where a UUID
job does not exist — so a job that is real and **spending** becomes unreportable. Turning CREATE on
before JOBS, or JOBS off while UUID jobs are still in flight, strands them exactly that way.

Until creation is cut over, JOBS on by itself is inert: no UUID job can exist, so every real poll
goes to the in-process map regardless. That stops being true the moment CREATE is enabled — do not
read "flag on, no errors" from this pre-CREATE era as a verified cutover.

Campaign traffic reaches campaign-service **through the gateway**, at `environment.LFX_V2_SERVICE`.
There is deliberately no chart parameter for a campaign-service base URL. The application does read
`LFX_V2_CAMPAIGN_SERVICE` and falls back to `LFX_V2_SERVICE` when it is unset — the same shape as
`LFX_V2_MEMBER_SERVICE`, `LFX_V2_COMMITTEE_SERVICE` and `LFX_V2_FORMATION_SERVICE`, none of which
this chart declares either.
The fallback is what makes the gateway the default, and the gateway is where the authorization
lives: Heimdall and OpenFGA enforce `campaign_manager` on the project in front of campaign-service,
while the service's own token check authenticates the caller without authorizing them for that
project. A base URL aimed at a service instance would therefore let any caller with a valid token
act on a project it holds no grant for, given a job id.

Omitting the key from `values.yaml` does not by itself close that path — `templates/deployment.yaml`
emits every entry in `.Values.environment`, so an override adds the variable without touching this
chart. All four variables are therefore rejected at render time by
`lfx-self-serve.environment.gatewayOnlyValidate`, and `helm template` fails with the reason rather
than producing a pod that silently bypasses the gateway. Declaring the key with an empty value is
still fine: the container treats it as unset and the application resolves it to `LFX_V2_SERVICE`. A
deployment that genuinely needs a direct address should drop the variable from that list in a
reviewed chart commit — a values override is invisible to review, a chart change is not.

#### Marketing Ops FGA Enforcement

| Parameter                                   | Description                                                                                    | Required | Default |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------- | -------- | ------- |
| `environment.LFX_MARKETING_OPS_FGA_ENABLED` | Gates FGA-based `marketing_auditor` / `campaign_manager` authorization on the marketing routes | No       | off     |

Same accepted-values and default-deny rules as the campaign-service cutover flags above. OFF (the
default) establishes an `executive_director`-only baseline: analytics routes already gated by
LFXV2-3294 preserve their prior behavior, while campaigns routes that previously had no
authorization middleware are intentionally tightened to ED-only. Deploying with the default value
still tightens authorization for campaigns — this is not a no-op rollback. ON adds a
root-writer bypass plus a root- or project-scoped `marketing_auditor` / `campaign_manager` FGA
grant as additional ways to pass — it never removes the existing ED path. LF Staff are not part
of what this flag adds: their bypass, where it exists at all, is wired per-endpoint (only the
analytics routes shared with the Marketing Overview widget, not Campaigns) and fires the same way
whether this flag is on or off.

This flag is deliberately independent of the client-side `marketing-ops-fga-enabled` OpenFeature
flag: the Web SDK never runs server-side, so a direct API caller with an FGA marketing relation
never executes the client-side UI guards at all — this server flag alone is what decides whether
that caller reaches the route. The client flag only controls whether a browser session shows the
Campaigns/Analytics affordance and lets its own route guards through; it has no effect on server
enforcement or on any non-browser caller. Both flags must be enabled for the feature to work
end-to-end through the UI, but the server flag is the only one that matters for a direct API call.

OFF by default is a hard requirement here, not a convenience default — the reverted PR #1112
caused a **total lockout for all users** when its UI guards shipped with no kill switch
(LFXV2-2231 gap-analysis G2). This flag lets a bad rollout be reverted with a value change, not a
revert PR. Unlike the campaign-service cutover flags, an overlapping rollout of THIS flag alone is
safe — no caller can be locked out — but it is not harmless: a caller who is ONLY an FGA
`marketing_auditor` / `campaign_manager` (no ED or root-writer persona, and not covered by an
`allowLfStaff` endpoint) will see a request succeed on a flag-on pod and get denied on a
flag-off pod purely depending on which pod answers. ED/root-writer callers, and LF Staff on the
endpoints that allow them, are unaffected either way, since those checks are reachable
regardless of this flag.

**Rollout ordering across the two flags (this order matters):**

1. Enable `LFX_MARKETING_OPS_FGA_ENABLED` and confirm the rolling update has fully converged — no
   pod still answering on the pre-flip image/config. A marketing-relation caller hitting a
   not-yet-converged pod during that window still falls back to the `executive_director`-only
   gate, which is a safe denial, not a lockout — but it does mean the client flag would be turning
   on a UI affordance (Campaigns/Analytics nav links) that some pods will still 403 on.
2. Only once the server flag has fully converged, enable the client-side
   `marketing-ops-fga-enabled` OpenFeature flag.

**Roll back in the opposite order:** disable the client flag first, confirm it, then disable the
server flag. Rolling the server flag back while the client flag is still on leaves the UI
advertising Campaigns/Analytics access to marketing-ops users that the BFF will now reject —
broken UX, not a security hazard, but avoidable by sequencing the rollback.

#### EasyCLA Signing Return Address

| Parameter                                | Description                                                                                                                                                                             | Required | Default   |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | --------- |
| `environment.ORG_EASYCLA_RETURN_IN_PATH` | Mint the corporate-signing `return_url` as `/org/{org}/easycla/{group}?signed=1` (organization in the path, spec 050) instead of the leftover `/org/easycla/{group}?org={org}&signed=1` | No       | `"false"` |

Rollout gate for [lfx-self-serve#2743](https://github.com/linuxfoundation/lfx-self-serve/issues/2743).
A `return_url` is fixed when the DocuSign session opens and is served by **whichever replica takes
the return**, minutes or days later — during a rolling deploy, or after a rollback, that can be a
release that only routes the leftover shape, where a new-shape return is an in-shell not-found.
Every release routes and reads the leftover shape, which is what makes `"false"` safe in any overlap.
Accepts the same spellings as the other server flags (`true`/`1`/`yes`/`on`).

Order:

1. Ship the release carrying the twin `/org/:orgSegment/easycla` route with this **off** (the default).
2. Once that release is the rollback floor, set `"true"` — dev first, and verify a real DocuSign
   return lands on `/org/{org}/easycla/{group}` — then prod.
3. One release after it has been on for a full signing-session lifetime, remove the leftover
   `/org/easycla` mount, its `?org=` reader and this knob together (#2743 item 4).

Rollback of step 2 is setting `"false"` again; returns already minted in the new shape keep landing
as long as the twin route is deployed, which is why step 1 precedes it.

#### CDP Companies

CDP company pages ([lfx-self-serve#2092](https://github.com/linuxfoundation/lfx-self-serve/issues/2092)) take no
settings: every section, the Overview and Projects included, is always served to the CDP audience, which is LF staff only.
The former switches (`LFX_ORG_LENS_CDP_GLOBAL_ORG_ADMINS`, `LFX_ORG_LENS_CDP_OVERVIEW`, `LFX_ORG_LENS_CDP_PROJECTS` and
`LFX_ORG_LENS_CDP_MEETINGS_GROUPS`) are removed, and a value left in an environment is ignored.

#### AI Service Configuration

| Parameter                  | Description                                                                                                                                                                           | Required | Default             |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------- |
| `environment.AI_PROXY_URL` | AI service proxy URL (OpenAI compatible)                                                                                                                                              | **Yes**  | -                   |
| `environment.AI_MODEL`     | Model sent to the proxy — a short name its `model_list` publishes. Unset or empty falls back to the code default. `temperature` is sent only to models known to accept it (see below) | No       | `claude-sonnet-4-5` |
| `environment.AI_API_KEY`   | API key for AI service                                                                                                                                                                | **Yes**  | -                   |

`AI_MODEL` makes a model swap a values change rather than a release. The server logs the resolved
model and its sampling mode once at startup (`ai_model_config`). Claude Opus 4.7 or later, any
5-series Claude model and any name the server does not recognise are sent no sampling parameter,
because those models answer a non-default `temperature` with a `400`.

#### Guild AI Integration

Server-side credentials for the Marketing OS agents proxy. Consumed only by the SSR server — never exposed to the browser.

| Parameter                                  | Description                                                                                                                                            | Required | Default                |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | ---------------------- |
| `environment.GUILD_API_URL`                | Guild API base URL                                                                                                                                     | No       | `https://app.guild.ai` |
| `environment.GUILD_API_KEY`                | API key for Guild workspace operations                                                                                                                 | **Yes**  | -                      |
| `environment.GUILD_WORKSPACE_OWNER`        | Guild workspace owner identifier. Defaults in code; override to target a different workspace                                                           | No       | `linux-foundation`     |
| `environment.GUILD_WORKSPACE_NAME`         | Guild workspace name. Defaults in code; override to target a different workspace                                                                       | No       | `marketing-os`         |
| `environment.GUILD_STRUCTURED_AGENT_INPUT` | Send the Message Foundation intake as a structured Guild `agent_input` instead of BFF-rendered text                                                    | No       | `"false"`              |
| `environment.MKTG_SLIDES_EXPORT_FOLDER_ID` | Google Drive folder new Slides export decks are created in. Defaults in code to the Marketing OS folder; set it outside production                     | No       | Marketing OS folder    |
| `environment.GITHUB_API_TOKEN`             | Token for the server-side README fetch. Unset uses unauthenticated GitHub (60 req/hour **per egress IP**); a public-repo token raises it to 5,000/hour | No       | -                      |

#### Runtime Client Configuration

| Parameter                     | Description                                                                                                                                                             | Required | Default           |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ----------------- |
| `environment.INTERCOM_APP_ID` | Public Intercom Messenger workspace App ID. Messenger loads only when set; identity verification uses the `http://lfx.dev/claims/intercom` Auth0 claim, not this value. | No       | - (Messenger off) |

#### Share Kit Configuration

| Parameter                            | Description                                                                                                                                                                       | Required | Default                |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ---------------------- |
| `environment.SHARE_KIT_MEMBER_CODES` | JSON object mapping an event slug to its member code, e.g. `{"example-summit-2027":"EXAMPLE20"}`. Real codes are set per environment in `lfx-v2-argocd`, never in this repository | No       | `{}` (no member offer) |

#### Snowflake Analytics Configuration

Required for analytics endpoints (active-weeks-streak, pull-requests-merged, code-commits):

| Parameter                               | Description                                      | Required | Default  |
| --------------------------------------- | ------------------------------------------------ | -------- | -------- |
| `environment.SNOWFLAKE_ACCOUNT`         | Snowflake account identifier (org-account)       | **Yes**  | -        |
| `environment.SNOWFLAKE_USER`            | Snowflake service user for read-only queries     | **Yes**  | -        |
| `environment.SNOWFLAKE_ROLE`            | Snowflake user role with SELECT-only permissions | **Yes**  | -        |
| `environment.SNOWFLAKE_DATABASE`        | Snowflake analytics database name                | **Yes**  | -        |
| `environment.SNOWFLAKE_WAREHOUSE`       | Snowflake warehouse for query execution          | **Yes**  | -        |
| `environment.SNOWFLAKE_API_KEY`         | Snowflake private key for authentication         | **Yes**  | -        |
| `environment.SNOWFLAKE_LOG_LEVEL`       | Snowflake SDK log level                          | No       | `ERROR`  |
| `environment.SNOWFLAKE_LOCK_STRATEGY`   | Lock strategy for query deduplication            | No       | `memory` |
| `environment.SNOWFLAKE_MIN_CONNECTIONS` | Minimum connection pool size                     | No       | `2`      |
| `environment.SNOWFLAKE_MAX_CONNECTIONS` | Maximum connection pool size                     | No       | `10`     |

#### Logging Configuration

| Parameter               | Description                                | Required | Default |
| ----------------------- | ------------------------------------------ | -------- | ------- |
| `environment.LOG_LEVEL` | Application log level (info, debug, error) | No       | `info`  |

### Configuration Examples

#### Development Environment

```yaml
environment:
  NODE_ENV:
    value: 'development'
  ENV:
    value: 'development'
  LOG_LEVEL:
    value: 'debug'
  PCC_BASE_URL:
    value: 'http://localhost:4000'
  PCC_AUTH0_ISSUER_BASE_URL:
    value: 'https://linuxfoundation-dev.auth0.com/'
  LFX_V2_SERVICE:
    value: 'http://localhost:8080'
  NATS_URL:
    value: 'nats://localhost:4222'
```

#### Production Environment

```yaml
environment:
  NODE_ENV:
    value: 'production'
  ENV:
    value: 'production'
  LOG_LEVEL:
    value: 'info'
  PCC_BASE_URL:
    value: 'https://pcc.lfx.dev'
  PCC_AUTH0_ISSUER_BASE_URL:
    value: 'https://linuxfoundation.auth0.com/'
  LFX_V2_SERVICE:
    value: 'https://api.lfx.dev'
  NATS_URL:
    value: 'nats://nats-cluster:4222'
```

### Security Considerations

- **Always use Kubernetes secrets** for sensitive values like API keys, client secrets, and database credentials
- **Never commit secrets** to version control or include them in plain text in values files
- **Use separate Auth0 tenants** for different environments (dev, staging, production)
- **Rotate secrets regularly** and use different credentials for each environment
- **Limit API key permissions** to only what's necessary for the application to function

### Troubleshooting Environment Variables

Common issues and solutions:

1. **Auth0 callback errors**: Ensure `PCC_BASE_URL` matches the callback URL configured in Auth0
2. **API service errors**: Check that `LFX_V2_SERVICE` endpoint is accessible from the cluster
3. **NATS connection issues**: Ensure `NATS_URL` points to a reachable NATS server
4. **AI service failures**: Verify `AI_PROXY_URL` and `AI_API_KEY` are valid and have sufficient quota

### Service Parameters

| Parameter             | Description         | Default     |
| --------------------- | ------------------- | ----------- |
| `service.type`        | Service type        | `ClusterIP` |
| `service.port`        | Service port        | `80`        |
| `service.targetPort`  | Target port         | `4000`      |
| `service.annotations` | Service annotations | `{}`        |

### Ingress Parameters

| Parameter             | Description                 | Default |
| --------------------- | --------------------------- | ------- |
| `ingress.enabled`     | Enable ingress              | `false` |
| `ingress.className`   | Ingress class name          | `""`    |
| `ingress.annotations` | Ingress annotations         | `{}`    |
| `ingress.hosts`       | Ingress hosts configuration | `[]`    |
| `ingress.tls`         | Ingress TLS configuration   | `[]`    |

### External Secrets Operator Integration

This chart supports the [External Secrets Operator](https://external-secrets.io/) for managing secrets from external providers like AWS Secrets Manager, HashiCorp Vault, Azure Key Vault, etc.

#### Prerequisites

1. Install the External Secrets Operator in your cluster:

   ```bash
   helm repo add external-secrets https://charts.external-secrets.io
   helm install external-secrets \
     external-secrets/external-secrets \
     -n external-secrets-system \
     --create-namespace
   ```

2. Configure appropriate IRSA (AWS), Workload Identity (GCP/Azure), or service account credentials for accessing your secret provider.

#### Configuration Parameters

| Parameter                                 | Description                                      | Default        |
| ----------------------------------------- | ------------------------------------------------ | -------------- |
| `externalSecrets.enabled`                 | Enable External Secrets integration              | `false`        |
| `externalSecrets.provider`                | Provider configuration (required when enabled)   | `{}`           |
| `externalSecrets.name`                    | Name of the ExternalSecret resource              | Auto-generated |
| `externalSecrets.target.name`             | Target Kubernetes Secret name (required)         | `""`           |
| `externalSecrets.target.template`         | Template for generating the secret content       | `{}`           |
| `externalSecrets.target.creationPolicy`   | Secret creation policy (Owner/Orphan/Merge/None) | `Owner`        |
| `externalSecrets.refreshInterval`         | How often to sync secrets from provider          | `10m`          |
| `externalSecrets.dataFrom`                | Fetch multiple secrets using queries (required)  | `[]`           |
| `externalSecrets.annotations`             | Annotations for ExternalSecret resource          | `{}`           |
| `externalSecrets.secretStore.name`        | Name of the SecretStore resource                 | Auto-generated |
| `externalSecrets.secretStore.annotations` | Annotations for SecretStore resource             | `{}`           |

#### Usage Examples

##### AWS Secrets Manager with IRSA

```yaml
externalSecrets:
  enabled: true
  provider:
    aws:
      service: SecretsManager
      region: us-east-1
      auth:
        jwt:
          serviceAccountRef:
            name: lfx-self-serve-sa # ServiceAccount with IRSA annotation
  target:
    name: lfx-self-serve
  dataFrom:
    - find:
        tags:
          service: lfx-self-serve
      rewrite:
        - merge: {}
```

#### Integration with Application

When External Secrets is enabled, the chart will:

1. Create a `SecretStore` resource configured with your provider
2. Create an `ExternalSecret` resource that fetches and syncs secrets
3. Generate a Kubernetes `Secret` with the fetched values

The application can then reference these secrets in environment variables:

```yaml
environment:
  PCC_AUTH0_CLIENT_SECRET:
    valueFrom:
      secretKeyRef:
        name: lfx-self-serve # Or your custom target name
        key: PCC_AUTH0_CLIENT_SECRET
```
