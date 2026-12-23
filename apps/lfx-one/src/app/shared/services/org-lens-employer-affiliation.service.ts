// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal, Signal, WritableSignal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ORG_AFFILIATION_LOOKUP_TIMEOUT_MS } from '@lfx-one/shared/constants';
import { AffiliationAnswer, AffiliationProbe, OrgLensEmployerAffiliation } from '@lfx-one/shared/interfaces';
import { catchError, defer, distinctUntilChanged, filter, finalize, map, Observable, of, scan, startWith, switchMap, take, timeout } from 'rxjs';

import { AccountContextService } from './account-context.service';
import { OrgClaOnlyAccessService } from './org-cla-only-access.service';
import { OrgRoleGrantsService } from './org-role-grants.service';
import { UserService } from './user.service';

/**
 * #4314 — the caller's own employer and whether it is an LF member, for the Org Lens empty states.
 *
 * Only ever asked for the callers who need it: once the role-grants lookup has answered and the caller
 * holds nothing, which is exactly the population that lands on an empty state instead of a page. Staff
 * and anyone with a grant never trigger the request.
 *
 * Nothing here decides a state — `OrgLensEmptyStateService` does. This service only answers "who do
 * they work for" and "is that company a member", and says plainly when it could not find out
 * (`lookupFailed`), because an unknown must never render as "your employer is not a member".
 */
/**
 * The question half of a probe key (`<workExperienceRevision>:<refreshCount>`) — the work history the
 * answer is about. Equal across a Retry, which re-asks the same question; different across a
 * work-history edit, which asks a new one about a different employer.
 */
function probeQuestion(key: string | null): string | null {
  if (key === null) {
    return null;
  }
  const separator = key.indexOf(':');
  return separator === -1 ? key : key.slice(0, separator);
}

@Injectable({
  providedIn: 'root',
})
export class OrgLensEmployerAffiliationService {
  private readonly http = inject(HttpClient);
  private readonly accountContext = inject(AccountContextService);
  private readonly roleGrants = inject(OrgRoleGrantsService);
  private readonly claOnlyAccess = inject(OrgClaOnlyAccessService);
  private readonly userService = inject(UserService);

  /** Bumped by {@link refresh} to re-ask the same question (the shared Retry). */
  private readonly refreshCount: WritableSignal<number> = signal(0);

  /** Backing signal for {@link memberVerdictRefreshing}. */
  private readonly memberVerdictRefreshingInternal: WritableSignal<boolean> = signal(false);

  /**
   * The grants lookup actually answered, and the staff check with it. `loaded()` alone is not that: it
   * is also set on a transport failure, where the grant sets are empty because nothing was read, not
   * because the caller holds nothing.
   *
   * Mirrors `OrgLensEmptyStateService.classifyLookup(false)` for this population (which by construction
   * holds nothing): rules 2-4 settle such a caller on `could-not-load` or `staff-check-failed` whatever
   * the employer answer turns out to be, so asking spends a CDP round trip and a warehouse scan on
   * wording nothing renders — and the shared Retry, which binds to `refreshing()`, would stay busy on
   * that probe long after the roster half came back. The two must stay in step: an outcome that stops
   * being an outage there belongs here too.
   */
  private readonly lookupAnswered: Signal<boolean> = computed(
    () => this.roleGrants.lookupOutcome() === 'ok' && !this.claOnlyAccess.lookupFailed() && this.roleGrants.staffCheck() !== 'failed'
  );

  /**
   * The caller is in the population this question is about: the grants lookup has answered, they are
   * not staff, they hold no organization, and they are not an LF contractor. Anything else leaves the
   * probe idle and silent.
   *
   * Contractors are excluded for the same reason `OrgAffiliationService.getRoleGrantAffiliation` excludes
   * them: rule 5 settles their page on `contractorVerdict` before any employer answer is read, so asking
   * would spend a CDP round trip and a warehouse scan on a verdict nothing renders — and Retry would
   * spend them again.
   */
  private readonly inPopulation: Signal<boolean> = computed(
    () =>
      this.roleGrants.loaded() &&
      this.lookupAnswered() &&
      !this.roleGrants.isStaff() &&
      !this.roleGrants.isContractor() &&
      !this.accountContext.hasOrgSelectorAccess()
  );

  /**
   * …and #4225 has not already answered for them. Rule 6 of the classifier asks that verdict first, so
   * for a caller whose employer is a known LF member this probe's answer is never read — asking anyway
   * would spend a CDP round trip and a Snowflake query on wording that is already decided.
   */
  private readonly needed: Signal<boolean> = computed(() => this.inPopulation() && !this.roleGrants.affiliatedToMember());

  /**
   * Opens on the first tick where the caller is in the population, so an edit made before the grants
   * lookup has answered waits for it instead of being dropped. Re-subscribed per edit; it never emits
   * for staff or for anyone holding an organization, who have no verdict worth re-asking.
   */
  private readonly inPopulationReached: Observable<boolean> = toObservable(this.inPopulation).pipe(
    filter((inPopulation) => inPopulation),
    take(1)
  );

  /**
   * #4225's verdict is derived from the same work history as this probe, but it rides the role-grants
   * response and is cached server-side. The classifier reads it before anything here, so an edit that
   * replaces a member employer with a non-member one would otherwise keep answering `affiliated-no-grant`
   * from the stale verdict and never reach the state this service exists to render. Re-ask it — cache
   * bypassed — on the same revision the probe keys off.
   *
   * A subscription rather than an `effect()`: this is state-changing work, which the frontend checklist
   * reserves `effect()` against (`docs/architecture/frontend/state-management.md`, "Signal-to-RxJS State
   * Bridges"). `switchMap` also means a second edit supersedes one still waiting on the population.
   */
  private readonly memberVerdictInvalidation = toObservable(this.userService.workExperienceRevision)
    .pipe(
      // 0 is the seed, not an edit: the initial grants load has already asked.
      filter((revision) => revision > 0),
      switchMap(() => this.inPopulationReached),
      // The guard belongs inside the inner observable, not on this pipe: an outer `catchError` would
      // swap the whole stream for its fallback and complete it, ending the very subscription it is
      // meant to protect. `refresh` reports its own failures and completes, so nothing errors here
      // today — but this stream lives for the session, and one error would silently stop later edits
      // invalidating #4225's verdict, stranding a caller who moves to a non-member employer on
      // `affiliated-no-grant`.
      switchMap(() =>
        defer(() => {
          this.memberVerdictRefreshingInternal.set(true);
          return this.roleGrants.refresh(true);
        }).pipe(
          catchError((error: unknown) => {
            console.warn('[OrgLensEmployerAffiliationService] member-verdict invalidation failed', error);
            return of(undefined);
          }),
          // Also on error and on a second edit superseding this one, so the flag can never latch the
          // page on its skeleton. `refresh` reports its own failure through `lookupOutcome: 'failed'`,
          // which rule 2 renders as `could-not-load` with a Retry.
          finalize(() => this.memberVerdictRefreshingInternal.set(false))
        )
      ),
      takeUntilDestroyed()
    )
    .subscribe();

  /**
   * What the probe is asking about: `null` when nothing should be asked, otherwise a key that changes
   * whenever the answer could have. The caller's own work history is in it, so following the state's
   * "Update employer affiliation" CTA and coming back re-asks instead of repeating the stale answer —
   * a root-provided service outlives that round trip.
   */
  private readonly probeKey: Signal<string | null> = computed(() =>
    this.needed() ? `${this.userService.workExperienceRevision()}:${this.refreshCount()}` : null
  );

  private readonly probe: Signal<AffiliationProbe> = toSignal(
    toObservable(this.probeKey).pipe(
      distinctUntilChanged(),
      switchMap(
        (key): Observable<AffiliationProbe> =>
          key === null
            ? of<AffiliationProbe>({ key: null, answer: null, inFlight: false })
            : this.fetch().pipe(
                map((answer): AffiliationProbe => ({ key, answer, inFlight: false })),
                startWith<AffiliationProbe>({ key, answer: null, inFlight: true })
              )
      ),
      // Carry the previous answer through a re-ask of the *same* question. Without this, Retry on the
      // employer outage replaces that state — and the Retry control inside it — with a skeleton until
      // the new answer lands, and `could-not-load` momentarily reads as `no-organization` on the way.
      //
      // Only across a Retry, never across a work-history edit (Cursor, PR #4319). An edit changes the
      // question: the carried answer names the employer the caller has just replaced, and carrying it
      // would render rule 7's copy — with that old employer's name — or, when the carried verdict was
      // `member`, `no-organization`, as soon as the grants refresh lands and releases the page. The
      // two requests are independent and either may land first, so this cannot lean on
      // `memberVerdictRefreshing` holding the page: an edit drops the answer and `pending` holds the
      // skeleton until the probe itself has re-answered.
      scan((previous, next) =>
        next.inFlight && previous.answer !== null && probeQuestion(previous.key) === probeQuestion(next.key) ? { ...next, answer: previous.answer } : next
      )
    ),
    { initialValue: { key: null, answer: null, inFlight: false } as AffiliationProbe }
  );

  /**
   * The probe's answer, but only when it answers the question being asked *now*.
   *
   * `probe` is driven by `toObservable`, which runs in an effect, so a work-history edit moves
   * `workExperienceRevision` a tick before the pipeline that re-asks on it has run at all. In that
   * window the probe still holds the previous employer's answer, and every signal derived from it
   * would speak for the employer the caller has just replaced — rule 7 rendering
   * `affiliated-non-member` under the old name (Copilot, PR #4319).
   *
   * The `scan` already refuses to carry an answer across an edit, but that is the pipeline, and this
   * is the window before the pipeline. Comparing the answer's own revision against the current one
   * closes it without waiting for any effect. A Retry moves `refreshCount`, not the revision, so the
   * answer it is re-asking is still current and stays on screen.
   */
  private readonly currentAnswer: Signal<AffiliationAnswer | null> = computed(() => {
    const probe = this.probe();
    return probeQuestion(probe.key) === String(this.userService.workExperienceRevision()) ? probe.answer : null;
  });

  /**
   * The probe is owed an answer and has not given one — hold the page on its skeleton until it has.
   *
   * Anything that is not an answer counts, `idle` included: `toObservable` drives the probe from an
   * effect, so between `needed` turning true and that effect running the probe is still `idle`. Reading
   * that as settled would let `no-organization` — the "add an affiliation" copy this state exists to
   * replace — render for a tick before the skeleton. An answer from a superseded work-history revision
   * counts too, for the same reason: see {@link currentAnswer}.
   */
  public readonly pending: Signal<boolean> = computed(() => this.needed() && this.currentAnswer() === null);

  /**
   * A re-ask is out and a previous answer is still on screen — the shared Retry's employer half.
   * Distinct from {@link pending}, which is the first answer and holds the page on its skeleton:
   * here the state is already rendered, so the Retry control binds to this and stays put.
   */
  public readonly refreshing: Signal<boolean> = computed(() => this.needed() && this.currentAnswer() !== null && this.probe().inFlight);

  /** The request did not land, so "no membership" is unknown rather than false. */
  public readonly lookupFailed: Signal<boolean> = computed(() => this.needed() && this.currentAnswer()?.status === 'failed');

  /** The caller's current employer from their own profile; `null` when they have none, or nothing was asked. */
  public readonly employerName: Signal<string | null> = computed(() => {
    const answer = this.currentAnswer();
    return answer?.status === 'answered' ? answer.affiliation.employerName : null;
  });

  /**
   * A *checked* "this caller is affiliated with a company that holds no active LF membership". False
   * while the answer is missing, failed, `unresolved` (the employer did not match an account, so its
   * membership was never established), or the caller has no employer at all — every case that must
   * not render copy stating a company is not a member.
   */
  public readonly affiliatedToNonMember: Signal<boolean> = computed(() => {
    const answer = this.currentAnswer();
    return answer?.status === 'answered' && !!answer.affiliation.employerName && answer.affiliation.membership === 'non-member';
  });

  /**
   * #4225's verdict is being re-asked after a work-history edit, so the one in hand is stale: it was
   * resolved from the employer the caller has just replaced. Rule 6 must neither render from it nor
   * fall past it to rule 7 in the meantime — the page waits instead.
   *
   * This used to be a positive `affiliatedToMember` from this probe, accepted by rule 6 alongside
   * #4225's. Copilot (PR #4319) was right that it cannot be: the name match resolves "Acme" to a
   * single member account "Acme Ltd" while the id route resolves the same work-history entry to a
   * different, non-member "Acme International". Promoting the name-only positive would then render
   * `affiliated-no-grant` and send a non-member's employee to administrators who cannot grant them
   * anything — the dead end #4314 exists to close. The ambiguity guard cannot catch this: both names
   * reduce cleanly, to *different* keys, so nothing looks conflated. Only identity answers it, so the
   * readiness gap is closed by waiting for the identity route rather than by guessing ahead of it.
   */
  public readonly memberVerdictRefreshing: Signal<boolean> = this.memberVerdictRefreshingInternal.asReadonly();

  /** Re-ask the question — the shared Retry's employer half. */
  public refresh(): void {
    this.refreshCount.update((count) => count + 1);
  }

  private fetch(): Observable<AffiliationAnswer> {
    return this.http.get<OrgLensEmployerAffiliation>('/api/profile/employer-affiliation').pipe(
      // `settled` holds the page on its skeleton until this answers, so an answer that never comes —
      // a hung warehouse read, a dropped socket — would strand every grant-less caller there with no
      // Retry to reach. Bounded by the same budget #4225 gives its sibling lookup; a timeout is a
      // failed lookup, which renders `could-not-load` and its Retry rather than a silent skeleton.
      timeout(ORG_AFFILIATION_LOOKUP_TIMEOUT_MS),
      map((affiliation): AffiliationAnswer => ({ status: 'answered', affiliation })),
      catchError((error) => {
        console.warn('[OrgLensEmployerAffiliationService] employer affiliation lookup failed', error);
        return of<AffiliationAnswer>({ status: 'failed' });
      })
    );
  }
}
