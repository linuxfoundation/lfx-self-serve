# Runtime Configuration Injection

This document describes how client-side configuration values (LaunchDarkly, DataDog RUM, etc.) are injected at **runtime** instead of build time, allowing a single Docker image to be deployed across all environments.

## Overview

Runtime configuration values are:

- **Injected at container startup** via environment variables
- **Transferred from server to browser** using Angular's TransferState
- **Not baked into the Docker image** during build
- **Environment-specific** without requiring separate builds

**Examples:** LaunchDarkly client ID, DataDog RUM client token

## Architecture

### Data Flow

```text
Container Start (ENV vars: LD_CLIENT_ID, DD_RUM_CLIENT_ID, etc.)
        │
        ▼
Express Server reads process.env
        │
        ▼
SSR Request → server.ts builds RuntimeConfig object
        │
        ▼
Angular SSR renders → REQUEST_CONTEXT contains runtimeConfig
        │
        ▼
provideRuntimeConfig() stores config in TransferState
        │
        ▼
HTML sent to browser with TransferState serialized
        │
        ▼
Browser hydrates → TransferState contains config
        │
        ▼
provideFeatureFlags() reads config from TransferState
        │
        ▼
LaunchDarkly/DataDog initialize with runtime values
```

### Provider Architecture

The runtime configuration system uses two providers:

```text
┌─────────────────────────────────────────────────────────────┐
│                     app.config.ts                            │
├─────────────────────────────────────────────────────────────┤
│  providers: [                                                │
│    ...                                                       │
│    provideRuntimeConfig(),  // Must be first                │
│    provideFeatureFlags(),   // Uses runtime config          │
│    // provideDataDog(),     // Future: will use config      │
│  ]                                                           │
└─────────────────────────────────────────────────────────────┘
```

1. **`runtime-config.provider.ts`**: Sets up TransferState with config from server
2. **`feature-flag.provider.ts`**: Reads config and initializes LaunchDarkly
3. **Future providers**: Can use the same pattern for DataDog, analytics, etc.

## Implementation Details

### RuntimeConfig Interface

**File:** `packages/shared/src/interfaces/runtime-config.interface.ts`

```typescript
export interface RuntimeConfig {
  launchDarklyClientId: string;
  dataDogRumClientId: string;
  dataDogRumApplicationId: string;
  allowedTracingUrls: string[];
  intercomAppId: string;
}
```

### Server-Side Configuration

**File:** `apps/lfx-one/src/server/server.ts`

The Express server reads environment variables and passes them to Angular:

```typescript
// Build runtime config from environment variables
const runtimeConfig: RuntimeConfig = {
  launchDarklyClientId: process.env['LD_CLIENT_ID'] || '',
  dataDogRumClientId: process.env['DD_RUM_CLIENT_ID'] || '',
  dataDogRumApplicationId: process.env['DD_RUM_APPLICATION_ID'] || '',
  allowedTracingUrls: [process.env['LFX_V2_SERVICE'], process.env['PCC_BASE_URL']].filter(Boolean) as string[],
  intercomAppId: process.env['INTERCOM_APP_ID'] || '',
};

angularApp.handle(req, {
  auth,
  runtimeConfig, // Passed via REQUEST_CONTEXT
  providers: [
    { provide: APP_BASE_HREF, useValue: process.env['PCC_BASE_URL'] },
    { provide: REQUEST, useValue: req },
  ],
});
```

### Runtime Config Provider

**File:** `apps/lfx-one/src/app/shared/providers/runtime-config.provider.ts`

```typescript
async function initializeRuntimeConfig(): Promise<void> {
  const transferState = inject(TransferState);
  const reqContext = inject(REQUEST_CONTEXT, { optional: true });

  // Server-side: Store config to TransferState for browser hydration
  if (reqContext?.runtimeConfig) {
    transferState.set(RUNTIME_CONFIG_KEY, reqContext.runtimeConfig);
  }
}

export const provideRuntimeConfig = (): EnvironmentProviders => provideAppInitializer(initializeRuntimeConfig);
```

### Feature Flag Provider

**File:** `apps/lfx-one/src/app/shared/providers/feature-flag.provider.ts`

```typescript
async function initializeOpenFeature(): Promise<void> {
  // Skip on server - LaunchDarkly is browser-only
  if (typeof window === 'undefined') {
    return;
  }

  const transferState = inject(TransferState);
  const runtimeConfig = getRuntimeConfig(transferState);
  const clientId = runtimeConfig.launchDarklyClientId;

  if (!clientId) {
    console.warn('LaunchDarkly client ID not configured');
    return;
  }

  // Initialize LaunchDarkly with runtime client ID
  const provider = new LaunchDarklyClientProvider(clientId, { ... });
  await OpenFeature.setProviderAndWait(provider);
}
```

## Environment Variables

### Required Variables

| Variable                | Description                         | Example                    |
| ----------------------- | ----------------------------------- | -------------------------- |
| `LD_CLIENT_ID`          | LaunchDarkly client-side ID         | `691b727361cbf309e9d74468` |
| `DD_RUM_CLIENT_ID`      | DataDog RUM client token (future)   | `pub123456789`             |
| `DD_RUM_APPLICATION_ID` | DataDog RUM application ID (future) | `app-uuid-here`            |
| `INTERCOM_APP_ID`       | Intercom Messenger workspace App ID | `mxl90k6y`                 |

### Server-Side LaunchDarkly Variable

`LD_SDK_KEY` is the LaunchDarkly **server-side** SDK key. It is a secret, read by the Express server only and never exposed to the browser (unlike `LD_CLIENT_ID`). `LaunchDarklyServerService` uses it to evaluate per-user flags for access checks, such as `insights-public-api-token-access` for Insights API tokens and `event-share-kit` for public event share kits. Without it, server evaluations return their default (`false`), so nobody can use Insights API tokens, and every share kit shows as not found, until it is set. Store it in a secret, for example `valueFrom.secretKeyRef` in Kubernetes.

### Marketing OS Pilot Variable

`MARKETING_OS_PILOT_PROJECT_UID` is the project UID of The Linux Foundation (`tlf`) in this environment. The Marketing OS Site Health pilot compares it with the project the signed-in user's own lookup returns, and answers 404 unless they match. It is not a secret and has no default: unset or malformed keeps the pilot off even when the `marketing-os-site-health` flag is on. The pilot also needs `LD_SDK_KEY`, because that flag is evaluated on the server. See [Marketing OS pilot](architecture/backend/marketing-os-pilot.md).

### Server-Side Cache Variables

These configure the shared Valkey read-through cache (read by the Express server only; not exposed to the browser):

| Variable                | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Example              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| `VALKEY_URL`            | Shared Valkey connection URL. Requires a TLS-secured (`rediss://`) URL in production — the app refuses to start otherwise, since AuthStateService (#1938) and, when enabled, the session store write sensitive identifiers/tokens to it. Unset disables caching (direct-fetch fallback) for most features — but weekly-brief AI action-item extraction (LFXV2-3043) skips extraction entirely rather than direct-fetching, since the cache is the only bound on AI proxy spend for that endpoint; unset `VALKEY_URL` means that feature always returns zero items. The per-user meeting-invite lock (LFXV2 #2241) also depends on Valkey being reachable for cross-replica protection — when it's unset, or enabled but temporarily unreachable, that lock degrades to a per-replica in-memory mutex until Valkey is set/recovers. Flow C's CSRF state nonce (`AuthStateService`, #1938) also depends on this — unset, it falls back to storing the nonce on `req.appSession`, which is exposed to the concurrent session-write race the Valkey-backed record otherwise avoids. | `rediss://host:6379` |
| `VALKEY_KEY_NAMESPACE`  | Optional per-deployment cache-key namespace woven into the key prefix. When multiple deployments share one Valkey instance, set a distinct value per deployment so they never collide on cache keys. Leave unset when the cache is not shared across deployments.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `ui-pr-914`          |
| `SESSION_STORE_ENABLED` | Stores the OIDC session (including impersonation/API-gateway/profile tokens) server-side in Valkey keyed by an opaque session id, instead of the encrypted `appSession` cookie. No-op unless `VALKEY_URL` is also set. Toggling this flag changes what the `appSession` cookie means, which a rolling deploy can't interpret both ways at once — flip it only during a low-traffic window with a `Recreate` (no-overlap) rollout, in both directions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `"true"`             |

> **Toggling `SESSION_STORE_ENABLED` in a live cluster:** the chart's default `strategy` (`values.yaml`) is `RollingUpdate` with a `rollingUpdate` map already set. Helm deep-merges overrides, so `--set strategy.type=Recreate` alone keeps that existing `rollingUpdate` map — and Kubernetes rejects a Deployment where `strategy.type` is `Recreate` but `strategy.rollingUpdate` is still populated. Null it out explicitly:
>
> ```bash
> helm upgrade lfx-self-serve ./charts/lfx-self-serve \
>   --set strategy.type=Recreate \
>   --set strategy.rollingUpdate=null \
>   --set environment.SESSION_STORE_ENABLED.value=true
> ```
>
> Revert `strategy` back to the chart default (`RollingUpdate` with the existing `rollingUpdate` map) once the flag change has rolled out everywhere.

### Local Development

Add to your `.env` file (already gitignored):

```bash
# Runtime Client IDs for local development
LD_CLIENT_ID=your-launchdarkly-dev-client-id
DD_RUM_CLIENT_ID=your-datadog-rum-client-token
DD_RUM_APPLICATION_ID=your-datadog-rum-app-id
INTERCOM_APP_ID=your-intercom-app-id
```

The server reads these via `process.loadEnvFile` in development mode:

```typescript
if (process.env['NODE_ENV'] !== 'production') {
  try {
    process.loadEnvFile();
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.warn('[loadenvfile] failed to load .env:', err);
    }
  }
}
```

### Docker Deployment

Pass environment variables at container runtime:

```bash
docker run \
  -e LD_CLIENT_ID=prod-client-id \
  -e DD_RUM_CLIENT_ID=prod-rum-token \
  -e DD_RUM_APPLICATION_ID=prod-rum-app-id \
  -e INTERCOM_APP_ID=your-intercom-app-id \
  ghcr.io/linuxfoundation/lfx-self-serve:latest
```

### Kubernetes Deployment

Configure in your Kubernetes manifests or Helm values:

```yaml
env:
  - name: LD_CLIENT_ID
    valueFrom:
      secretKeyRef:
        name: lfx-one-secrets
        key: launchdarkly-client-id
  - name: DD_RUM_CLIENT_ID
    valueFrom:
      secretKeyRef:
        name: lfx-one-secrets
        key: datadog-rum-client-id
  - name: INTERCOM_APP_ID
    valueFrom:
      secretKeyRef:
        name: lfx-one-secrets
        key: intercom-app-id
```

## Benefits

### Single Docker Image

Build once, deploy anywhere:

```bash
# Same image for all environments
docker build -t lfx-one .

# Development
docker run -e LD_CLIENT_ID=dev-id lfx-one

# Staging
docker run -e LD_CLIENT_ID=staging-id lfx-one

# Production
docker run -e LD_CLIENT_ID=prod-id lfx-one
```

### No Secrets in Code

- Client IDs never committed to repository
- No secrets baked into Docker layers
- Configuration managed via environment

### Extensible Pattern

Add new runtime configurations easily:

1. Add property to `RuntimeConfig` interface
2. Read from `process.env` in `server.ts`
3. Access via `getRuntimeConfig(transferState)` in your provider

## Adding New Runtime Configuration

### Step 1: Update Interface

```typescript
// packages/shared/src/interfaces/runtime-config.interface.ts
export interface RuntimeConfig {
  launchDarklyClientId: string;
  dataDogRumClientId: string;
  dataDogRumApplicationId: string;
  newServiceClientId: string; // Add new property
}
```

### Step 2: Update Server

```typescript
// apps/lfx-one/src/server/server.ts
const runtimeConfig: RuntimeConfig = {
  launchDarklyClientId: process.env['LD_CLIENT_ID'] || '',
  dataDogRumClientId: process.env['DD_RUM_CLIENT_ID'] || '',
  dataDogRumApplicationId: process.env['DD_RUM_APPLICATION_ID'] || '',
  newServiceClientId: process.env['NEW_SERVICE_CLIENT_ID'] || '', // Add
};
```

### Step 3: Update Default Config

```typescript
// apps/lfx-one/src/app/shared/providers/runtime-config.provider.ts
export const DEFAULT_RUNTIME_CONFIG: RuntimeConfig = {
  launchDarklyClientId: '',
  dataDogRumClientId: '',
  dataDogRumApplicationId: '',
  newServiceClientId: '', // Add
};
```

### Step 4: Create Provider (if needed)

```typescript
// apps/lfx-one/src/app/shared/providers/new-service.provider.ts
async function initializeNewService(): Promise<void> {
  if (typeof window === 'undefined') return;

  const transferState = inject(TransferState);
  const config = getRuntimeConfig(transferState);

  if (!config.newServiceClientId) return;

  // Initialize your service
}

export const provideNewService = (): EnvironmentProviders => provideAppInitializer(initializeNewService);
```

### Step 5: Register Provider

```typescript
// apps/lfx-one/src/app/app.config.ts
providers: [
  provideRuntimeConfig(),
  provideFeatureFlags(),
  provideNewService(), // Add after provideRuntimeConfig
];
```

### Step 6: Update .env.example

```bash
# apps/lfx-one/.env.example
NEW_SERVICE_CLIENT_ID=your-new-service-client-id
```

## Troubleshooting

### Config Not Available in Browser

**Symptom:** `getRuntimeConfig()` returns default values

**Possible Causes:**

1. `provideRuntimeConfig()` not included in `app.config.ts`
2. `provideRuntimeConfig()` not before other providers that use it
3. Environment variable not set on server

**Solution:**

- Ensure provider order: `provideRuntimeConfig()` before `provideFeatureFlags()`
- Verify environment variable is set: `echo $LD_CLIENT_ID`
- Check server logs for config being passed

### TransferState Not Hydrating

**Symptom:** Config works on server but not browser

**Possible Causes:**

1. SSR not enabled
2. TransferState not serialized in HTML
3. Browser hydration disabled

**Solution:**

- Verify `provideClientHydration()` is in `app.config.ts`
- Check HTML source for `<script id="serverApp-state">` tag
- Ensure `withIncrementalHydration()` is configured

### Missing Environment Variable

**Symptom:** Warning "LaunchDarkly client ID not configured"

**Solution:**

1. **Local development:** Add to `.env` file
2. **Docker:** Pass with `-e LD_CLIENT_ID=xxx`
3. **Kubernetes:** Configure in deployment manifest

## Migration from Build-Time Injection

If migrating from the previous build-time approach:

1. **Remove** `LAUNCHDARKLY_CLIENT_ID` from `angular.json` define blocks
2. **Remove** `launchDarklyClientId` from environment files
3. **Remove** `declare const LAUNCHDARKLY_CLIENT_ID` from environment files
4. **Update** Dockerfile to remove `--mount=type=secret` for client IDs
5. **Update** GitHub workflows to remove AWS Secrets Manager steps for client IDs
6. **Add** environment variables to deployment configuration

## Related Documentation

- [Feature Flags](./architecture/frontend/feature-flags.md) - LaunchDarkly integration details
- Deployment - Chart README at `charts/lfx-self-serve/README.md`; deployed values, image tags, ApplicationSets in `lfx-v2-argocd` (`values/<env>/lfx-v2-ui.yaml`).
- [SSR Server](./architecture/backend/ssr-server.md) - Server-side rendering architecture
