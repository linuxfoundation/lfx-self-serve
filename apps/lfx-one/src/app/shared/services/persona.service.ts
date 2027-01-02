// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient } from '@angular/common/http';
import { afterNextRender, computed, inject, Injectable, Signal, signal, WritableSignal } from '@angular/core';
import { PERSONA_COOKIE_KEY, VALID_PERSONAS } from '@lfx-one/shared/constants';
import { Account, EnrichedPersonaProject, PersistedPersonaState, PersonaApiResponse, PersonaProject, PersonaType } from '@lfx-one/shared/interfaces';
import { isBoardScopedPersona, isProjectScopedPersona } from '@lfx-one/shared/utils';
import { SsrCookieService } from 'ngx-cookie-service-ssr';
import { catchError, Observable, of, take, tap } from 'rxjs';

import { isBrowserInviteLandingPath } from '../utils/invite-landing.util';
import { AccountContextService } from './account-context.service';
import { CookieRegistryService } from './cookie-registry.service';

@Injectable({
  providedIn: 'root',
})
export class PersonaService {
  private readonly http = inject(HttpClient);
  private readonly cookieService = inject(SsrCookieService);
  private readonly cookieRegistry = inject(CookieRegistryService);
  private readonly accountContextService = inject(AccountContextService);

  public readonly currentPersona: WritableSignal<PersonaType>;
  public readonly allPersonas: WritableSignal<PersonaType[]>;
  public readonly personaProjects: WritableSignal<Partial<Record<PersonaType, PersonaProject[]>>>;
  public readonly detectedProjects: WritableSignal<EnrichedPersonaProject[]>;
  private readonly lastKnownOrganizations: WritableSignal<Account[]> = signal<Account[]>([]);
  private readonly userSelected: WritableSignal<boolean>;

  public readonly isBoardScoped: Signal<boolean>;
  public readonly hasBoardRole: Signal<boolean>;
  public readonly hasProjectRole: Signal<boolean>;
  public readonly personaLoaded: WritableSignal<boolean>;
  /** True once enriched persona data has been fetched this session — guards against redundant refetches on re-navigation. */
  public readonly enrichedPersonasLoaded: WritableSignal<boolean> = signal<boolean>(false);
  /**
   * True when the latest root (unscoped) persona lookup failed (network error or an upstream `error`
   * payload) rather than answering. Last-known-good state is kept either way; consumers that would
   * read an empty result as "no access" use this to show a retryable error instead. Cleared by the
   * next answer, scoped or not — every answer carries the full persona set. A failed project-scoped
   * probe leaves it alone: it says nothing about the root lookup, and callers track it per project
   * (a late failure for a project the user has left must not flag the one now selected).
   */
  public readonly personaLookupFailed: WritableSignal<boolean> = signal<boolean>(false);
  /** `writer_guard` on the tenant root project — bypasses nav persona filtering; does not imply writer on a named project */
  public readonly isRootWriter: WritableSignal<boolean> = signal<boolean>(false);
  /** Member of the lf-staff team — unlocks executive-tier dashboards without granting the ED persona */
  public readonly isLFStaff: WritableSignal<boolean> = signal<boolean>(false);
  /**
   * `auditor_guard` FGA grant on the tenant ROOT project — the Formations queue's (`foundation/formations`,
   * GH-1958) authorization boundary. Unlike {@link isMarketingAuditor}/{@link isCampaignManager},
   * it has no project-scoped variant to race against, so it rides the same simple, ungated
   * write as {@link isRootWriter}/{@link isLFStaff} rather than the probe-recency machinery below.
   */
  public readonly isAuditor: WritableSignal<boolean> = signal<boolean>(false);
  /** Root- or project-scoped `marketing_auditor` FGA grant (project scope applies when the request carries `?project=`) (LFXV2-2235/LFXV2-2236). Always false while `ServerFeatureFlag.MarketingOpsFga` is off. */
  public readonly isMarketingAuditor: WritableSignal<boolean> = signal<boolean>(false);
  /** Root- or project-scoped `campaign_manager` FGA grant. Same flag caveat as {@link isMarketingAuditor}. */
  public readonly isCampaignManager: WritableSignal<boolean> = signal<boolean>(false);
  /**
   * The project slug the most recent *project-scoped* {@link refreshEnrichedPersonas} call verified
   * `isMarketingAuditor`/`isCampaignManager` against — `null` when the grant was confirmed root-scoped
   * (no `projectSlug` argument) or not confirmed at all. Callers that need to know which specific
   * foundation a marketing-only grant applies to (as opposed to `projectSelection`, which tracks
   * unrelated general navigation state) should read this instead (LFXV2-2235 review findings on
   * project-context.service.ts: neither a stale `projectSelection` nor a hardcoded TLF fallback
   * reliably identifies the verified project).
   */
  public readonly marketingGrantSlug: WritableSignal<string | null> = signal<string | null>(null);
  /**
   * Per-scope grant results keyed by the resolved grant scope — `null` for a confirmed ROOT-scoped
   * grant (either because the probe had no `projectSlug`, or because `isMarketingAuditorRootGrant`/
   * `isCampaignManagerRootGrant` confirmed root cascade), or the `projectSlug` string for a
   * project-scoped result. Written by every successful {@link applyPersonaResponse} write-through
   * and every {@link confirmActiveGrant} force-apply, so scope A's result is never overwritten by a
   * later cross-scope probe for scope B — B's write goes into key B, not key A (Copilot finding,
   * PR #1835: confirmActiveGrant force-write is overwritten by a later cross-scope probe).
   * Components should check their own foundation slug first, then fall back to the ROOT key.
   */
  private readonly _grantsByScope = signal<ReadonlyMap<string | null, { isCampaignManager: boolean; isMarketingAuditor: boolean }>>(new Map());
  /** @see {@link _grantsByScope} */
  public readonly grantsByScope = this._grantsByScope.asReadonly();
  /** True for EDs and LF Staff — the audience for Foundation Health, Marketing Overview, and Social Listening */
  public readonly canViewExecutiveDashboards: Signal<boolean>;
  /**
   * Monotonic counter tracking each {@link refreshEnrichedPersonas} call's *issuance* order.
   * Concurrent probes (route guard + sidebar-nav, or a rapid foundation switch) can resolve in a
   * different order than they were issued. This counter alone does not decide who may write the
   * shared grant signals — that guarantee lives on {@link latestAppliedGrantProbeId}, the applied
   * high-water mark: a response may write as long as its probeId is at least as new as the last
   * probe that actually *applied*, which lets an earlier-issued-but-still-in-flight probe write
   * even if a later probe was issued after it, so long as that later probe hasn't applied yet.
   *
   * This is deliberately global, not per-scope: an earlier per-scope version of this guard (see
   * git history) let an unrelated, differently-scoped probe's late-arriving response overwrite
   * `isMarketingAuditor`/`isCampaignManager` *after* a newer probe for the active foundation had
   * already written the correct value (Cursor Bugbot finding, PR #1835) — the per-scope check
   * only ever compared a response against other responses for its *own* scope, so it had no way
   * to detect that a different, more-recently-issued scope had already superseded it. Global
   * ordering fixes that, and is safe for the *signals* specifically because
   * `marketing-impact-access.guard.ts` / `campaign-access.guard.ts` never read these signals for
   * their own admit/deny decision — they decide from each call's own `response`, so a discarded
   * write here never causes a false denial (see those guards' spec files).
   */
  private latestGrantProbeId = 0;
  /**
   * High-water mark of the last probeId that actually **wrote** `isMarketingAuditor`/
   * `isCampaignManager`/`marketingGrantSlug` — distinct from {@link latestGrantProbeId}, which
   * marks probe *issuance*. Gating writes on `probeId >= latestAppliedGrantProbeId` instead of
   * exact equality against the issuance counter means a later-issued probe that never itself
   * writes anything (it errors, or its response is empty) can't permanently lock out an earlier,
   * still-in-flight probe's legitimate write just by having been issued — only a probe that goes
   * on to actually apply moves this mark forward (Cursor Bugbot finding, PR #1835: "Global probe
   * gate drops grant slug").
   */
  // Per relation: a probe that verified only one relation must not mark the other relation's grant
  // from an older probe as stale (Copilot finding, PR #3783).
  private readonly latestAppliedGrantProbeId: Record<'marketing' | 'campaign', number> = { marketing: 0, campaign: 0 };
  /**
   * Last probeId that wrote {@link marketingGrantSlug}. The slug is one scalar covering both relations,
   * so the per-relation marks above can't guard it: an older probe that applies only the relation a
   * newer probe left untouched would still pass its own relation's gate and repoint the slug at an
   * older foundation (#3824).
   */
  private latestAppliedGrantSlugProbeId = 0;
  /**
   * Last probeId that actually **applied** (wrote the signals for) a given scope (`projectSlug`, or
   * `undefined` for root) — used only by {@link confirmActiveGrant} to tell a genuine cross-scope
   * race (safe to override) apart from a same-scope race (not safe to override).
   * `latestGrantProbeId`/`latestAppliedGrantProbeId` are global by design so an unrelated scope's
   * newer probe can never block this scope's write, but that same bypass let a guard force-apply
   * its own response even after a *later-issued probe for its own scope* had already applied a more
   * current, different answer — reintroducing the exact clobber the recency gate exists to prevent,
   * just via a different door (Copilot finding, PR #1835).
   *
   * This tracks *applied* probes, not merely *issued* ones — an earlier version keyed off issuance
   * alone, which meant a later-issued same-scope probe that errored or otherwise never wrote
   * anything could still permanently block an earlier, still-in-flight probe's legitimate
   * force-apply, since its mere issuance already looked like a supersession (Cursor Bugbot + Copilot
   * findings, PR #1835). Only a probe that actually goes on to write moves this forward, matching
   * {@link latestAppliedGrantProbeId}'s same rationale one level down, per scope.
   */
  // Keyed per relation and queried scope ({@link scopeRecencyKey}), for the same reason as above.
  private readonly latestAppliedGrantProbeIdByScope = new Map<string, number>();
  /**
   * Last probeId that actually wrote a given **resolved** map key (`null` for ROOT, or the exact
   * `projectSlug` string) in {@link _grantsByScope} — distinct from
   * {@link latestAppliedGrantProbeIdByScope}, which is keyed by the *queried* `projectSlug` and
   * only gates {@link confirmActiveGrant}'s global-signal writes. Two probes queried for different
   * foundations can both resolve to the same ROOT (`null`) map key; gating solely on the queried
   * slug never sees that overlap, so a slower probe for foundation A could still overwrite `null`
   * after a newer probe for foundation B had already won that race (Cursor Bugbot finding,
   * PR #1835: "Stale ROOT grant race"). {@link writeGrantForScope} gates each write against this
   * map using the resolved key it is actually about to touch, closing that gap.
   *
   * Keyed by `${relation}:${resolvedKey}` (not just the resolved key) — `isMarketingAuditor` and
   * `isCampaignManager` resolve independently and a denial writes to both the queried slug and the
   * `null` key, so tracking a single shared entry per resolved key let one relation's denial write
   * (e.g. an implicit `isMarketingAuditor: false` touching `null`) poison the gate for the other
   * relation's unrelated grant write at that same key.
   */
  private readonly latestAppliedGrantProbeIdByResolvedKey = new Map<string, number>();
  /** Correlates a resolved {@link PersonaApiResponse} back to the probeId that produced it, so {@link confirmActiveGrant} can look up same-scope recency without changing `refreshEnrichedPersonas`'s public `Observable<PersonaApiResponse | null>` contract. */
  private readonly grantProbeIdByResponse = new WeakMap<object, number>();

  /** Set once an answer has filled the project lists — see {@link applyProjectLists}. */
  private hasProjectAnswer = false;

  public constructor() {
    const stored = this.loadFromCookie();
    this.currentPersona = signal<PersonaType>(stored?.primary ?? 'contributor');
    this.allPersonas = signal<PersonaType[]>(stored?.all ?? ['contributor']);
    this.userSelected = signal<boolean>(stored?.userSelected === true);
    this.personaProjects = signal<Partial<Record<PersonaType, PersonaProject[]>>>({});
    this.detectedProjects = signal<EnrichedPersonaProject[]>([]);
    this.isBoardScoped = computed(() => isBoardScopedPersona(this.currentPersona()));
    this.canViewExecutiveDashboards = computed(() => this.currentPersona() === 'executive-director' || this.isLFStaff());
    this.hasBoardRole = this.initHasBoardRole();
    this.hasProjectRole = this.initHasProjectRole();
    // Neither the cookie nor SSR carries personaProjects/detectedProjects (only the API filters out projects the caller can't read).
    this.personaLoaded = signal(false);

    afterNextRender(() => {
      if (isBrowserInviteLandingPath()) {
        return;
      }
      this.refreshFromApi();
    });
  }

  public setPersona(persona: PersonaType): void {
    this.currentPersona.set(persona);
    this.userSelected.set(true);
    this.persistCurrentState();
  }

  public setPersonas(primary: PersonaType, all: PersonaType[], organizations?: Account[]): void {
    this.currentPersona.set(primary);
    this.allPersonas.set(all);
    if (organizations !== undefined) {
      this.lastKnownOrganizations.set(organizations);
    }
    this.persistCurrentState();
  }

  /**
   * Fetches personas with enriched project metadata (name/logo/parent/description).
   * Overwrites the same signals as the initial refresh so downstream consumers upgrade automatically.
   * No-ops after the first successful fetch unless `force=true` — callers can trigger this on every
   * consumer init without causing redundant network traffic.
   */
  public refreshEnrichedPersonas(force: boolean = false, projectSlug?: string): Observable<PersonaApiResponse | null> {
    // A project-scoped grant call must not be skipped by the "already loaded" cache — a prior
    // fetch (root-scoped or for a different project) doesn't tell us about `projectSlug`.
    if (this.enrichedPersonasLoaded() && !force && !projectSlug) {
      return of(null);
    }
    const probeId = ++this.latestGrantProbeId;
    const url = projectSlug ? `/api/user/personas?enriched=true&project=${encodeURIComponent(projectSlug)}` : '/api/user/personas?enriched=true';
    return this.http.get<PersonaApiResponse>(url).pipe(
      take(1),
      catchError(() => of(null)),
      tap((response) => {
        this.applyPersonaResponse(response, probeId, projectSlug);
        if (response && !response.error) {
          this.grantProbeIdByResponse.set(response, probeId);
          this.enrichedPersonasLoaded.set(true);
          // Record which project this specific probe verified the grant against. Gated on the
          // same global probe-recency check as the grant booleans below, so this and
          // `isMarketingAuditor`/`isCampaignManager` always move together off the same
          // most-recently-issued response — a root-scoped call (no `projectSlug`) leaves this
          // untouched, since a ROOT grant isn't tied to one project.
          if (
            projectSlug &&
            ((response.isMarketingAuditor && probeId >= this.latestAppliedGrantProbeId.marketing) ||
              (response.isCampaignManager && probeId >= this.latestAppliedGrantProbeId.campaign))
          ) {
            this.writeGrantSlug(response, projectSlug, probeId);
          }
        }
      })
    );
  }

  /**
   * Force-applies a grant that a route guard has already decided admission from, bypassing the
   * probe-recency gate above.
   *
   * `campaign-access.guard.ts`/`marketing-impact-access.guard.ts` intentionally decide admit/deny
   * from each call's own `response` rather than `isMarketingAuditor`/`isCampaignManager` directly
   * — see `latestGrantProbeId`'s doc comment — so a discarded write from a differently-scoped,
   * more-recently-*issued* background probe (e.g. sidebar-nav) never causes a false denial. But
   * components downstream of a successful navigation (`MarketingImpactComponent`,
   * `CampaignsComponent`) read these same signals directly, with no probe of their own, so a
   * guard admitting from its own response while the signal lost the recency race left the very
   * page it just admitted to rendering its own no-access state (Copilot findings, PR #1835). A
   * guard resolving for the route about to be on screen is the most authoritative source for
   * what's true right now, so it must win outright instead of competing with the *global* recency
   * gate — but only when the race it's overriding is cross-scope. If a *later probe for this exact
   * scope has already applied* a different answer (tracked via
   * {@link latestAppliedGrantProbeIdByScope}), this response is genuinely stale, not just a victim
   * of the global/cross-scope gate, and force-applying it would restore exactly the clobber the
   * recency gate exists to prevent (Copilot finding, PR #1835). This deliberately checks the last
   * probe that *applied* for the scope, not merely the last one *issued* — an issuance-only check
   * let a later same-scope probe that errored or otherwise never wrote anything still block this
   * force-apply just by having been issued (Cursor Bugbot + Copilot findings, PR #1835). Callers
   * must only invoke this with an authoritative, non-errored response.
   */
  public confirmActiveGrant(
    response: Pick<
      PersonaApiResponse,
      | 'isMarketingAuditor'
      | 'isCampaignManager'
      | 'isMarketingAuditorRootGrant'
      | 'isCampaignManagerRootGrant'
      | 'marketingAuditorUnverified'
      | 'campaignManagerUnverified'
    >,
    projectSlug?: string
  ): void {
    // An unverified relation is not an answer to force-apply; keep its last-known-good value.
    const verified = this.verifiedGrantRelations(response);
    if (!verified.marketing && !verified.campaign) return;
    const probeId = this.grantProbeIdByResponse.get(response);
    // Stale per relation: a later probe for this scope that applied one relation leaves the other open.
    const isFresh = (relation: 'marketing' | 'campaign'): boolean => {
      const latest = this.latestAppliedGrantProbeIdByScope.get(this.scopeRecencyKey(relation, projectSlug));
      return probeId === undefined || latest === undefined || probeId >= latest;
    };
    const apply = { marketing: verified.marketing && isFresh('marketing'), campaign: verified.campaign && isFresh('campaign') };
    if (!apply.marketing && !apply.campaign) return;
    if (apply.marketing) this.isMarketingAuditor.set(response.isMarketingAuditor ?? false);
    if (apply.campaign) this.isCampaignManager.set(response.isCampaignManager ?? false);
    if (projectSlug && ((apply.marketing && response.isMarketingAuditor) || (apply.campaign && response.isCampaignManager))) {
      this.writeGrantSlug(response, projectSlug, probeId);
    }
    // Also write to per-scope map — same rationale as the write in applyPersonaResponse.
    // After this point the component reads from the map (not the global signals), so a later
    // cross-scope probe that passes the global recency gate cannot clobber this scope's result
    // (Copilot finding, PR #1835: confirmActiveGrant force-write overwritten by later probe).
    // Gating against the resolved map key (not this queried `projectSlug`) is handled inside
    // writeGrantForScope itself — see latestAppliedGrantProbeIdByResolvedKey.
    this.writeGrantForScope(response, projectSlug, probeId, apply);
    this.markScopeApplied(apply, projectSlug, probeId);
  }

  /**
   * `isMarketingAuditor`/`isCampaignManager` alone can't tell a ROOT-cascading grant apart from one
   * scoped only to `projectSlug` — the backend collapses "ROOT grant OR project-scoped grant" into a
   * single boolean (Copilot finding, PR #1835). `isMarketingAuditorRootGrant`/`isCampaignManagerRootGrant`
   * disambiguate: when the grant actually came from the ROOT check, `marketingGrantSlug` must stay
   * `null` (the documented ROOT sentinel, see its field comment) instead of being pinned to this one
   * project — otherwise switching to a different foundation would spuriously read as a scope mismatch
   * and deny a grant that legitimately cascades everywhere.
   *
   * `marketingGrantSlug` is a single scalar covering both relations, so when one relation is
   * ROOT-scoped and the other is project-scoped on the same response, this can't report both
   * answers at once — it deliberately resolves to `projectSlug` (not `null`) whenever *either*
   * active relation is project-scoped. Reporting `null` (ROOT) here would let the project-scoped
   * relation's grant appear to cascade to every foundation, which is the unsafe direction; pinning
   * to `projectSlug` only under-scopes the ROOT-cascading relation for this one legacy fallback
   * signal, which the caller-side slug-mismatch check merely treats as "recheck this foundation"
   * (Copilot finding, PR #1835: OR'd root flags collapsed two independently-scoped relations into
   * one answer). {@link writeGrantForScope} does not have this ambiguity — it resolves each
   * relation's scope independently — so this conflation only affects the legacy fallback path.
   */
  private resolveGrantSlug(
    response: Pick<PersonaApiResponse, 'isMarketingAuditor' | 'isCampaignManager' | 'isMarketingAuditorRootGrant' | 'isCampaignManagerRootGrant'>,
    projectSlug: string
  ): string | null {
    const marketingIsRoot = response.isMarketingAuditor ? !!response.isMarketingAuditorRootGrant : undefined;
    const campaignIsRoot = response.isCampaignManager ? !!response.isCampaignManagerRootGrant : undefined;
    if (marketingIsRoot === false || campaignIsRoot === false) {
      return projectSlug;
    }
    if (marketingIsRoot === true || campaignIsRoot === true) {
      return null;
    }
    return projectSlug;
  }

  /**
   * Points {@link marketingGrantSlug} at this probe's foundation unless a newer probe already wrote it,
   * then advances the slug's own mark. A response with no recorded probe (`probeId` undefined) always
   * writes, as it does for the grant signals.
   */
  private writeGrantSlug(
    response: Pick<PersonaApiResponse, 'isMarketingAuditor' | 'isCampaignManager' | 'isMarketingAuditorRootGrant' | 'isCampaignManagerRootGrant'>,
    projectSlug: string,
    probeId: number | undefined
  ): void {
    if (probeId !== undefined && probeId < this.latestAppliedGrantSlugProbeId) return;
    this.marketingGrantSlug.set(this.resolveGrantSlug(response, projectSlug));
    if (probeId !== undefined) this.latestAppliedGrantSlugProbeId = probeId;
  }

  private scopeRecencyKey(relation: 'marketing' | 'campaign', projectSlug?: string): string {
    return `${relation}:${projectSlug ?? '__root__'}`;
  }

  /** Advances the queried scope's applied-probe mark for each relation that applied, never moving it back. */
  private markScopeApplied(applied: { marketing: boolean; campaign: boolean }, projectSlug?: string, probeId?: number): void {
    if (probeId === undefined) return;
    for (const relation of ['marketing', 'campaign'] as const) {
      if (!applied[relation]) continue;
      const key = this.scopeRecencyKey(relation, projectSlug);
      const latest = this.latestAppliedGrantProbeIdByScope.get(key);
      if (latest === undefined || probeId > latest) this.latestAppliedGrantProbeIdByScope.set(key, probeId);
    }
  }

  /** Which marketing relations a response actually verified — an unverified one is `false` for "couldn't check". */
  private verifiedGrantRelations(response: Pick<PersonaApiResponse, 'marketingAuditorUnverified' | 'campaignManagerUnverified'>): {
    marketing: boolean;
    campaign: boolean;
  } {
    return { marketing: !response.marketingAuditorUnverified, campaign: !response.campaignManagerUnverified };
  }

  /**
   * Writes a grant result into {@link _grantsByScope}. Each relation (`isMarketingAuditor`,
   * `isCampaignManager`) is resolved to its own scope key independently:
   *
   * - **Granted**: written to the scope-appropriate key — `null` for ROOT, `projectSlug` for
   *   project-scoped. This prevents a ROOT grant from clobbering a separately-cached project entry
   *   and vice versa (Cursor Bugbot finding, PR #1835: "ROOT map key polluted"). The response also
   *   resolves the *other* key to `false` — a grant response reflects both the ROOT and
   *   project-scoped checks the server ran to decide which key is true, so the non-target key is
   *   known-false, not merely stale-unknown; leaving it untouched let a previously-cached `true` at
   *   that key survive a grant that has since narrowed to the other scope (Copilot finding, PR
   *   #1835: "positive grant doesn't clear stale opposite-key true").
   * - **Denied**: written to *both* the queried project key and the `null` (ROOT) key. The server
   *   checks both ROOT and project-scoped access before returning `false`, so a denial is
   *   authoritative for all scope paths — it must clear any stale cached entry regardless of where
   *   the prior grant was stored (Copilot finding, PR #1835: "revocations must invalidate every key").
   *
   * Centralises the update pattern shared by {@link applyPersonaResponse} and
   * {@link confirmActiveGrant} so the two write sites cannot silently diverge.
   *
   * When `probeId` is provided, each individual write is additionally gated against
   * {@link latestAppliedGrantProbeIdByResolvedKey} for the exact key it targets — not the queried
   * `projectSlug` — so two probes for different foundations that both resolve to the same ROOT
   * (`null`) key correctly race against each other instead of each seeing an untouched gate for
   * their own queried slug (Cursor Bugbot finding, PR #1835: "Stale ROOT grant race").
   */
  private writeGrantForScope(
    response: Pick<PersonaApiResponse, 'isMarketingAuditor' | 'isCampaignManager' | 'isMarketingAuditorRootGrant' | 'isCampaignManagerRootGrant'>,
    projectSlug?: string,
    probeId?: number,
    verified: { marketing: boolean; campaign: boolean } = { marketing: true, campaign: true }
  ): void {
    const marketingGranted = response.isMarketingAuditor ?? false;
    const campaignGranted = response.isCampaignManager ?? false;
    const marketingIsRoot = marketingGranted && !!response.isMarketingAuditorRootGrant;
    const campaignIsRoot = campaignGranted && !!response.isCampaignManagerRootGrant;

    // Without a projectSlug there is no project key to hold a grant that does not cascade from ROOT
    // (ROOT `global_marketing_ops`), and the null key means "every project", so it is stored at
    // neither and the null key is cleared instead.
    const marketingGrantedKey = marketingIsRoot ? null : projectSlug;
    const campaignGrantedKey = campaignIsRoot ? null : projectSlug;
    // Denial is authoritative for both ROOT (null) and project scope: clear all paths.
    const denialKeys: (string | null)[] = [projectSlug ?? null, null].filter(
      (k, i, a) => a.indexOf(k) === i // deduplicate
    );

    // Composite key: same resolved key (e.g. `null`) is gated independently per relation, so a
    // marketing write/denial can never block an unrelated campaign write at that same key.
    const gateKey = (relation: 'marketing' | 'campaign', key: string | null): string => `${relation}:${key ?? '__root__'}`;
    const canWrite = (relation: 'marketing' | 'campaign', key: string | null): boolean => {
      if (probeId === undefined) return true;
      const latest = this.latestAppliedGrantProbeIdByResolvedKey.get(gateKey(relation, key));
      return latest === undefined || probeId >= latest;
    };
    const markWritten = (relation: 'marketing' | 'campaign', key: string | null): void => {
      if (probeId === undefined) return;
      const composite = gateKey(relation, key);
      const latest = this.latestAppliedGrantProbeIdByResolvedKey.get(composite);
      if (latest === undefined || probeId > latest) {
        this.latestAppliedGrantProbeIdByResolvedKey.set(composite, probeId);
      }
    };

    // An unverified relation writes nothing, so its last-known-good entries stand.
    const marketingWriteKey =
      verified.marketing && marketingGranted && marketingGrantedKey !== undefined && canWrite('marketing', marketingGrantedKey)
        ? marketingGrantedKey
        : undefined;
    // A granted response also resolves the other key to known-false; a fully-denied response
    // clears both keys — either way the untargeted key(s) get an explicit false write.
    const marketingClearKeys = verified.marketing
      ? (marketingGranted ? denialKeys.filter((key) => key !== marketingGrantedKey) : denialKeys).filter((key) => canWrite('marketing', key))
      : [];
    const campaignWriteKey =
      verified.campaign && campaignGranted && campaignGrantedKey !== undefined && canWrite('campaign', campaignGrantedKey) ? campaignGrantedKey : undefined;
    const campaignClearKeys = verified.campaign
      ? (campaignGranted ? denialKeys.filter((key) => key !== campaignGrantedKey) : denialKeys).filter((key) => canWrite('campaign', key))
      : [];

    if (marketingWriteKey !== undefined) markWritten('marketing', marketingWriteKey);
    marketingClearKeys.forEach((key) => markWritten('marketing', key));
    if (campaignWriteKey !== undefined) markWritten('campaign', campaignWriteKey);
    campaignClearKeys.forEach((key) => markWritten('campaign', key));

    this._grantsByScope.update((m) => {
      const next = new Map(m);
      const mergeInto = (key: string | null, patch: Partial<{ isCampaignManager: boolean; isMarketingAuditor: boolean }>): void => {
        const existing = next.get(key) ?? { isCampaignManager: false, isMarketingAuditor: false };
        next.set(key, { ...existing, ...patch });
      };

      if (marketingWriteKey !== undefined) {
        mergeInto(marketingWriteKey, { isMarketingAuditor: true });
      }
      for (const key of marketingClearKeys) {
        mergeInto(key, { isMarketingAuditor: false });
      }

      if (campaignWriteKey !== undefined) {
        mergeInto(campaignWriteKey, { isCampaignManager: true });
      }
      for (const key of campaignClearKeys) {
        mergeInto(key, { isCampaignManager: false });
      }

      return next;
    });
  }

  private refreshFromApi(): void {
    this.http
      .get<PersonaApiResponse>('/api/user/personas')
      .pipe(
        take(1),
        catchError(() => of(null))
      )
      .subscribe((response) => {
        // If an `?enriched=true` request resolved first, keep its FGA grants: this request carries no `?project=`,
        // so it must not overwrite a project-scoped answer. The project lists are merged in `applyProjectLists`.
        if (this.enrichedPersonasLoaded() && response && !response.error) {
          this.applyPersonaResponse(
            {
              ...response,
              isMarketingAuditor: this.isMarketingAuditor(),
              isCampaignManager: this.isCampaignManager(),
            },
            undefined,
            undefined,
            // The merged response's `*RootGrant` fields are stale (carried over from the
            // no-`?project=` bootstrap payload) while `isMarketingAuditor`/`isCampaignManager` above
            // were just patched in from the live, possibly project-scoped signals — re-deriving a
            // scope key from that mismatched pair would poison the ROOT map entry with a
            // project-only grant (David Deal finding, PR #1835). The map is already correct from
            // whichever call originally set these signals, so skip re-writing it here.
            true
          );
          return;
        }
        this.applyPersonaResponse(response);
      });
  }

  /**
   * Replaces the project lists with an answer's, with one rule for every answer after the first, whatever order they arrive in:
   * a row without `tierResolved` (kept by the server only because its batch lookup failed) is never newly introduced. If the
   * held lists have it, the held metadata stays (with the new roles); if they don't, an earlier answer left it out and the caller can't open it.
   */
  private applyProjectLists(response: PersonaApiResponse): void {
    if (!this.hasProjectAnswer) {
      this.hasProjectAnswer = true;
      this.personaProjects.set(response.personaProjects);
      this.detectedProjects.set(response.projects);
      return;
    }
    const held = new Map(this.detectedProjects().map((project) => [project.projectUid, project]));
    const projects = response.projects.flatMap((project) => {
      if (project.tierResolved) return [project];
      const known = held.get(project.projectUid);
      // The held metadata, but this answer's roles: detection is fresh even when the metadata lookup failed.
      return known ? [{ ...known, personas: project.personas, detections: project.detections }] : [];
    });
    const kept = new Map(projects.map((project) => [project.projectUid, project]));
    const personaProjects: PersonaApiResponse['personaProjects'] = {};
    for (const [persona, rows] of Object.entries(response.personaProjects) as [PersonaType, PersonaProject[]][]) {
      personaProjects[persona] = rows.flatMap((row) => {
        const project = kept.get(row.projectUid);
        return project ? [{ projectUid: project.projectUid, projectSlug: project.projectSlug, projectName: project.projectName }] : [];
      });
    }
    this.personaProjects.set(personaProjects);
    this.detectedProjects.set(projects);
  }

  private applyPersonaResponse(response: PersonaApiResponse | null, probeId?: number, projectSlug?: string, skipGrantScopeWrite?: boolean): void {
    if (!response || response.error) {
      // Preserve last-known-good grants on a failed/errored refetch — a transient network or
      // upstream failure must not silently revoke access that was already confirmed.
      console.warn('[PersonaService] Persona API returned error or empty response, keeping last-known-good state:', {
        error: response?.error,
        currentPersona: this.currentPersona(),
        allPersonas: this.allPersonas(),
      });
      if (!projectSlug) this.personaLookupFailed.set(true);
      this.personaLoaded.set(true);
      return;
    }

    this.personaLookupFailed.set(false);
    console.info('[PersonaService] Persona detection response:', response);
    this.applyProjectLists(response);
    this.isRootWriter.set(response.isRootWriter ?? false);
    this.isLFStaff.set(response.isLFStaff ?? false);
    this.isAuditor.set(response.isAuditor ?? false);
    // Only apply grant fields from a probe that is at least as new as the last one that actually
    // wrote these signals — a slower response for a foundation the user has already navigated
    // away from must not clobber the grant a newer, faster-resolving probe already wrote for the
    // current foundation (LFXV2-2235). Gating on the applied high-water mark rather than the
    // issuance counter also means a later-issued probe that itself never writes (error/empty
    // response) can't block this one just by having been issued — see `latestAppliedGrantProbeId`.
    // A grant whose check failed upstream (`marketingAuditorUnverified` / `campaignManagerUnverified`)
    // is `false` for "couldn't check", not "denied": keep that relation's last-known-good value — in
    // the signals and the per-scope map — while still applying the relation that was verified.
    const verified = this.verifiedGrantRelations(response);
    const anyVerified = verified.marketing || verified.campaign;
    if (verified.marketing && (probeId === undefined || probeId >= this.latestAppliedGrantProbeId.marketing)) {
      this.isMarketingAuditor.set(response.isMarketingAuditor ?? false);
      if (probeId !== undefined) this.latestAppliedGrantProbeId.marketing = probeId;
    }
    if (verified.campaign && (probeId === undefined || probeId >= this.latestAppliedGrantProbeId.campaign)) {
      this.isCampaignManager.set(response.isCampaignManager ?? false);
      if (probeId !== undefined) this.latestAppliedGrantProbeId.campaign = probeId;
    }
    // The per-scope map write must not share the global gate above — nesting it there meant a
    // probe for scope A could be dropped entirely (including its per-scope write) just because an
    // unrelated scope B's probe applied more recently, leaving scope A's map entry stale or
    // missing indefinitely (Cursor Bugbot finding, PR #1835: "stale ROOT grant persists").
    // writeGrantForScope gates each write itself against the *resolved* map key it targets (not
    // this queried `projectSlug`), so two differently-queried probes that both resolve to the same
    // ROOT key correctly race against each other (Cursor Bugbot finding, PR #1835: "Stale ROOT
    // grant race").
    if (anyVerified && !skipGrantScopeWrite) {
      this.writeGrantForScope(response, projectSlug, probeId, verified);
    }
    // Record that this queried scope was applied here, independent of the write gating above —
    // confirmActiveGrant's own same-queried-scope recency check reads this same map, and it must
    // see every probe that applied via this method (not only ones that applied via
    // confirmActiveGrant itself), or it can no longer detect a same-scope probe that has already
    // superseded it.
    this.markScopeApplied(verified, projectSlug, probeId);

    if (response.personas.length > 0) {
      const current = this.currentPersona();
      const canPreserveCurrent = this.userSelected() && response.personas.includes(current);

      if (canPreserveCurrent) {
        // User's explicit choice wins — only refresh the allowed list and organizations.
        this.allPersonas.set(response.personas);
        if (response.organizations !== undefined) {
          this.lastKnownOrganizations.set(response.organizations);
        }
        this.persistCurrentState();
      } else {
        // User's choice is stale (role revoked) — drop the pin so detection takes over.
        if (this.userSelected()) {
          this.userSelected.set(false);
        }
        this.setPersonas(response.personas[0], response.personas, response.organizations);
      }
    } else if (response.organizations) {
      this.lastKnownOrganizations.set(response.organizations);
      this.persistCurrentState();
    }

    if (response.organizations) {
      if (response.organizations.length > 0) {
        console.info('[PersonaService] Detected organizations:', response.organizations);
      }
      this.accountContextService.initializeUserOrganizations(response.organizations);
    }

    this.personaLoaded.set(true);
  }

  private persistCurrentState(): void {
    this.persistToCookie({
      primary: this.currentPersona(),
      all: this.allPersonas(),
      organizations: this.lastKnownOrganizations(),
      userSelected: this.userSelected(),
    });
  }

  private persistToCookie(state: PersistedPersonaState): void {
    this.cookieService.set(PERSONA_COOKIE_KEY, JSON.stringify(state), {
      expires: 30,
      path: '/',
      sameSite: 'Lax',
      secure: typeof window !== 'undefined' && window.location.protocol === 'https:',
    });
    this.cookieRegistry.registerCookie(PERSONA_COOKIE_KEY);
  }

  private loadFromCookie(): PersistedPersonaState | null {
    try {
      const stored = this.cookieService.get(PERSONA_COOKIE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as PersistedPersonaState;
        if (parsed.primary && VALID_PERSONAS.has(parsed.primary) && parsed.all?.length > 0 && parsed.all.every((p) => VALID_PERSONAS.has(p))) {
          return parsed;
        }
      }
    } catch {
      /* invalid cookie data */
    }
    return null;
  }

  private initHasBoardRole(): Signal<boolean> {
    return computed(() => this.allPersonas().some((p) => isBoardScopedPersona(p)));
  }

  private initHasProjectRole(): Signal<boolean> {
    return computed(() => this.allPersonas().some((p) => isProjectScopedPersona(p)));
  }
}
