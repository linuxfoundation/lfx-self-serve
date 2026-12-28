# Marketing OS embedding

LFX One can show a dedicated Marketing OS instance at the existing project and foundation Marketing OS routes. Both routes use the existing `mktg-os-agents-enabled` flag. Without a configured mapping, the built-in Marketing kit and normal logout behavior remain available as before.

## Configuration

Set `MKTG_OS_EMBED_INSTANCES` on the SSR server to a JSON object mapping each exact project slug to a distinct HTTPS origin. The following addresses are examples.

```json
{
  "tlf": "https://tlf.example.org",
  "agentic-ai-foundation": "https://aaif.example.org",
  "pytorch": "https://pytorch.example.org"
}
```

HTTP is accepted only on loopback for local testing. Invalid entries are ignored. Conflicting normalized slugs or origins disable the map. No parent lookup or fallback tenant is used. SSR sends only a configuration boolean. The authenticated access endpoint returns the origin for the selected project.

Provide `MKTG_OS_EMBED_TICKET_KEY` to the server from a secret as an Ed25519 private PEM or base64-encoded PEM. Each instance needs the paired public key, issuer `lfx-one`, the exact host origin, and its own HTTPS origin as audience and public URL. An absent or invalid signing key prevents new sessions. Keep the private key out of runtime config, logs and client bundles.

## Session and navigation

- Authenticated `GET /api/mktg-os-embed/access?project=<slug>` and `GET /api/mktg-os-embed/ticket?project=<slug>` check the server flag, LFX project resolution with the caller's credentials, and live membership with a signed `check-access` request to the mapped instance. The endpoints each allow 20 requests per user per pod per minute and set `Cache-Control: no-store`.
- Only active members can sign in. Impersonation, a missing username, and failed membership checks cannot issue sign-in tickets. Each v2 ticket lasts 60 seconds and names the user and audience. The instance checks replay and permissions when exchanging it at `POST /api/auth/embed/session`.
- The frame opens with `nav=host`. Host and frame exchange navigation and ticket messages using the exact origin and expected window. Routes must be local to the frame. The host never puts a ticket in a URL.
- LFX logout sends a signed `sign-out` to each mapped origin before ending the OIDC session. The host waits at most 2.5 seconds. A failed call can leave that instance's session active. Investigate any such warnings and revoke the affected session at the instance.

For rollout, first verify the three trust configurations, frame policy and instance memberships. Enable the flag only for the planned cohort. Exercise direct links, switching tenants, blocked users, impersonation, back navigation, logout and the unconfigured kit. To stop new sign-ins, disable the flag. Keep the map and key present until existing instance sessions have been revoked or expired, then remove the settings to restore the default routes and logout.
