// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { WEBSITE_EDITOR_ERRORS, WEBSITE_EDITOR_RECEIPTS } from '@lfx-one/shared/constants/marketing-os-websites-editor.constants';
import type {
  DirectPublication,
  DirectPublishRequest,
  WebsiteAccess,
  WebsiteChange,
  WebsiteCommand,
  WebsiteDecision,
  WebsiteItem,
  WebsiteOpen,
  WebsitePublication,
  WebsiteReview,
  WebsiteReviewRequest,
  WebsiteReviews,
  WebsiteSaved,
} from '@lfx-one/shared/interfaces/marketing-os-websites-editor.interface';
import { MarketingOsService } from '@services/marketing-os.service';
import { concatMap, forkJoin, from, last, map, Observable, of, Subscription, switchMap, tap } from 'rxjs';

/** One route and one signed session. A page change cancels even the read after a write. */
@Injectable()
export class WebsiteEditorService {
  private readonly mos = inject(MarketingOsService);
  private readonly destroy = inject(DestroyRef);
  private readonly scope = signal<WebsiteAccess | null>(null);
  private readonly uncertain = signal<string | null>(null);
  private readonly generation = this.mos.generation();
  private request?: Subscription;
  private siteId = '';
  private item: WebsiteItem = { type: 'page', id: 0 };

  public readonly page = signal<WebsiteOpen | null>(null);
  public readonly publicId = signal('');
  public readonly developmentId = computed(() => this.scope()?.id ?? '');
  public readonly reviews = signal<WebsiteReviews | null>(null);
  public readonly reviewId = signal<string | null>(null);
  public readonly publication = signal<WebsitePublication | null | undefined>(undefined);
  public readonly history = signal<DirectPublication[] | null>(null);
  public readonly busy = signal('');
  public readonly error = signal('');
  public readonly notice = signal('');
  public readonly stale = signal(false);
  public readonly review = computed(() => this.reviews()?.reviews.find((row) => row.id === this.reviewId()));
  public readonly writable = computed(() => {
    const page = this.page();
    return !!(page?.canEdit && this.scope()?.canEdit && !page.view.readOnly && (!page.hold || page.hold.personId === page.you) && !this.stale());
  });
  public readonly canPublish = computed(() => this.writable() && this.scope()?.canPublish === true);
  public readonly direct = computed(() => this.canPublish() && this.scope()?.canPublishDirect === true);
  public readonly unresolved = computed(() => {
    const receipt = this.publication();
    return (
      !!this.uncertain() ||
      (!!receipt && !['published', 'restored'].includes(receipt.state)) ||
      this.history()?.some((p) => !['published', 'restored'].includes(p.state)) === true
    );
  });
  public readonly waiting = computed(() => this.reviews()?.reviews.find((r) => r.senderId === this.page()?.you && r.status === 'waiting'));
  public readonly canSend = computed(() => this.writable() && !!this.reviews() && !this.waiting() && !this.unresolved());
  public readonly canReview = computed(() => {
    const review = this.review();
    return (
      this.writable() &&
      review?.status === 'waiting' &&
      review.reviewerId === this.page()?.you &&
      review.reviewerId !== review.senderId &&
      review.version.source === this.page()?.draft.source
    );
  });
  public readonly canWithdraw = computed(() => !!this.waiting() && this.waiting() === this.review() && this.writable());
  public readonly canPublishReview = computed(() => {
    const r = this.review(),
      page = this.page();
    return (
      this.canPublish() &&
      !this.unresolved() &&
      this.publication() === null &&
      r?.status === 'signed' &&
      r.senderId === page?.you &&
      r.version.source === page.draft.source &&
      r.version.revision === page.draft.revision
    );
  });
  public readonly canRestore = computed(() => {
    const receipt = this.publication();
    return (
      this.canPublish() &&
      !this.unresolved() &&
      this.review()?.senderId === this.page()?.you &&
      receipt?.state === 'published' &&
      !!receipt.version &&
      receipt.version === this.page()?.draft.source
    );
  });
  public readonly canRestoreDirect = computed(() => {
    const receipt = this.history()?.[0];
    return this.direct() && !this.unresolved() && receipt?.state === 'published' && !!receipt.version && receipt.version === this.page()?.draft.source;
  });

  public constructor() {
    this.destroy.onDestroy(() => this.request?.unsubscribe());
  }

  public open(siteId: string, id: string, review: string | null): void {
    this.request?.unsubscribe();
    this.busy.set('');
    this.notice.set('');
    this.error.set('');
    this.page.set(null);
    this.scope.set(null);
    this.publicId.set('');
    this.reviews.set(null);
    this.history.set(null);
    this.publication.set(undefined);
    this.reviewId.set(review);
    this.uncertain.set(null);
    this.siteId = siteId;
    this.item = { type: 'page', id: Number(id) };
    if (!this.mos.session()?.features?.siteEditor || !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(this.item.id) || !siteId) {
      this.siteId = '';
      this.error.set('This page isn’t available to edit. Choose a connected page in Websites.');
      return;
    }
    this.reload();
  }

  public reload(): void {
    if (!this.siteId || !this.item.id || !this.current() || !this.mos.session()?.features?.siteEditor) return;
    this.run('Opening the WordPress page…', this.read(), () => this.stale.set(false), 'Couldn’t open the WordPress page. Reload to try again.');
  }

  public selectReview(id: string): void {
    if (!this.current() || !this.reviews()?.reviews.some((row) => row.id === id)) return;
    this.reviewId.set(id);
    this.publication.set(undefined);
    this.run('Checking publication status…', this.readPublication(), () => undefined, 'Couldn’t check the publication status. Reload before publishing.');
  }

  public save(command: WebsiteCommand, done: () => void): void {
    const page = this.page();
    if (!page || !this.current() || !this.writable() || this.waiting() || this.unresolved()) return;
    const save = this.mos.post<WebsiteSaved>(this.base() + '/changes', { requestId: crypto.randomUUID(), command }).pipe(
      switchMap((saved) => {
        const draft = saved.items.find((row) => this.matches(row.item));
        if (saved.you !== page.you || !draft || draft.source !== page.draft.source) throw new Error('Draft changed');
        this.page.set({ ...page, draft });
        done();
        this.notice.set('Saved to the draft. The WordPress page hasn’t changed.');
        this.reviews.set(null);
        return this.readReviews();
      })
    );
    this.run('Saving the draft…', save, () => undefined, 'Couldn’t confirm the draft and review status. Reload before continuing.');
  }

  /** Apply multiple draft edits sequentially through the exact same revision-safe, undoable pipeline. */
  public saveMany(commands: WebsiteCommand[], done: (appliedCount: number) => void): void {
    const page = this.page();
    if (!page || !commands.length || !this.current() || !this.writable() || this.waiting() || this.unresolved()) return;
    let applied = 0;
    const batch = from(commands).pipe(
      concatMap((command) =>
        this.mos.post<WebsiteSaved>(this.base() + '/changes', { requestId: crypto.randomUUID(), command }).pipe(
          tap((saved) => {
            const current = this.page();
            const draft = saved.items.find((row) => this.matches(row.item));
            if (!current || saved.you !== current.you || !draft || draft.source !== current.draft.source) throw new Error('Draft changed');
            this.page.set({ ...current, draft });
            applied++;
          })
        )
      ),
      last(),
      switchMap(() => {
        done(applied);
        this.notice.set(`Applied ${applied} recommendation${applied === 1 ? '' : 's'} to the draft. Edit any field or click Review draft to publish.`);
        this.reviews.set(null);
        return this.readReviews();
      })
    );
    this.run(
      `Applying ${commands.length} recommendations to draft…`,
      batch,
      () => undefined,
      'Couldn’t finish applying all recommendations. Reload to check saved draft changes.'
    );
  }

  public send(changes: WebsiteChange[], reviewerId: string): void {
    const page = this.page();
    if (
      !page ||
      !this.current() ||
      !this.canSend() ||
      !this.validChoice(changes) ||
      reviewerId === page.you ||
      !this.reviews()?.reviewers.some((person) => person.id === reviewerId)
    )
      return;
    const body: WebsiteReviewRequest = { ...this.choice(page, changes), reviewerId };
    this.reviewWrite('/reviews', body, 'Sending for review…', 'Sent for review. WordPress hasn’t changed.');
  }

  public decide(action: WebsiteDecision['action'], text: string): void {
    const review = this.review();
    if (!this.current() || !review || !(action === 'withdraw' ? this.canWithdraw() : this.canReview())) return;
    const version = { number: review.number, sha256: review.sha256 };
    let body: WebsiteDecision;
    if (action === 'approve') body = { ...version, action, confirm: true, ...(text.trim() && { text: text.trim() }) };
    else if (action === 'ask-for-change') {
      if (!text.trim()) return;
      body = { ...version, action, text: text.trim() };
    } else body = { ...version, action };
    this.reviewWrite('/reviews/' + encodeURIComponent(review.id) + '/decision', body, 'Saving the decision…', 'Decision saved. WordPress hasn’t changed.');
  }

  public publishDirect(changes: WebsiteChange[]): void {
    const page = this.page();
    if (!page || !this.current() || !this.direct() || !this.history() || !this.canSend() || !this.validChoice(changes)) return;
    const body: DirectPublishRequest = { ...this.choice(page, changes), source: page.draft.source, requestId: crypto.randomUUID() };
    this.writeWordPress('/publish', body, body.requestId, false);
  }

  public restoreDirect(): void {
    const receipt = this.history()?.[0];
    if (!receipt || !this.current() || !this.canRestoreDirect()) return;
    this.writeWordPress(
      '/publications/' + encodeURIComponent(receipt.publicationId) + '/rollback',
      { version: receipt.version, confirm: true },
      receipt.publicationId,
      true
    );
  }

  public publishReviewed(restore: boolean): void {
    const review = this.review();
    if (!review || !this.current() || !(restore ? this.canRestore() : this.canPublishReview())) return;
    const body = { number: review.number, sha256: review.sha256, confirm: true, ...(restore && { version: this.publication()?.version }) };
    this.writeWordPress('/reviews/' + encodeURIComponent(review.id) + (restore ? '/rollback' : '/publish'), body, review.id, restore);
  }

  private read(): Observable<void> {
    return this.mos.get<{ sites: WebsiteAccess[] }>('/site-checks/sites').pipe(
      switchMap(({ sites }) => {
        const site = sites.find((row) => row.id === this.siteId && row.approved === false && row.canEdit === true);
        const origin = sites.find((row) => row.approved && row.draftSiteId === site?.id);
        if (!site || !origin) {
          this.scope.set(null);
          this.page.set(null);
          throw new Error('Site unavailable');
        }
        this.scope.set(site);
        this.publicId.set(origin.id);
        return this.mos.post<WebsiteOpen>(this.base() + '/open', { item: this.item });
      }),
      switchMap((page) => {
        if (!this.matches(page.view.item) || !this.matches(page.draft.item) || page.you !== this.mos.session()?.person.id) {
          this.page.set(null);
          this.scope.set(null);
          throw new Error('Page unavailable');
        }
        this.page.set(page);
        this.reviews.set(null);
        this.history.set(null);
        this.publication.set(undefined);
        return forkJoin([this.readReviews(), this.readHistory()]);
      }),
      map(() => undefined)
    );
  }

  private readHistory(): Observable<void> {
    if (!(this.scope()?.canReadDirectReceipts ?? this.scope()?.canPublishDirect)) return of(undefined);
    return this.mos.get<{ publications: DirectPublication[] }>(this.base() + '/publications', this.query()).pipe(
      map(({ publications }) => {
        const valid = publications.filter((row) => this.matches(row.item));
        this.history.set(valid);
        if (valid.some((row) => row.publicationId === this.uncertain() && (row.state === 'published' || row.state === 'restored'))) this.uncertain.set(null);
      })
    );
  }

  private readReviews(): Observable<void> {
    return this.mos.get<WebsiteReviews>(this.base() + '/reviews', this.query()).pipe(
      switchMap((data) => {
        const reviews = data.reviews.filter((row) => row.version.siteId === this.siteId && this.matches(row.version.item));
        this.reviews.set({ ...data, reviews });
        if (!this.reviewId()) this.reviewId.set(reviews[0]?.id ?? null);
        this.publication.set(undefined);
        return this.readPublication();
      })
    );
  }

  private readPublication(): Observable<void> {
    const review = this.review();
    const canRead = this.scope()?.canReadReceipts ?? this.scope()?.canPublish;
    if (!review || !canRead || review.senderId !== this.page()?.you || !['signed', 'superseded'].includes(review.status)) return of(undefined);
    return this.mos.get<{ publication: WebsitePublication | null }>(this.base() + '/reviews/' + encodeURIComponent(review.id) + '/publication').pipe(
      map(({ publication }) => {
        if (publication && (publication.reviewId !== review.id || !this.matches(publication.item))) throw new Error('Receipt does not match review');
        this.publication.set(publication);
        if (publication && publication.reviewId === this.uncertain() && ['published', 'restored'].includes(publication.state)) this.uncertain.set(null);
      })
    );
  }

  private reviewWrite(path: string, body: WebsiteDecision | WebsiteReviewRequest, busy: string, notice: string): void {
    const write = this.mos.post<WebsiteReview>(this.base() + path, body).pipe(
      switchMap((row) => {
        this.reviewId.set(row.id);
        this.notice.set(notice);
        return this.readReviews();
      })
    );
    this.run(busy, write, () => undefined, 'Couldn’t confirm the review. Reload to see its status.');
  }

  /** A missing acknowledgement is never an invitation to send a second WordPress write. */
  private writeWordPress(path: string, body: unknown, id: string, restore: boolean): void {
    this.uncertain.set(id);
    const write = this.mos.post<WebsitePublication | DirectPublication>(this.base() + path, body).pipe(
      switchMap((receipt) => {
        if (!this.matches(receipt.item) || ('reviewId' in receipt ? receipt.reviewId : receipt.publicationId) !== id) throw new Error('Unexpected receipt');
        this.notice.set(WEBSITE_EDITOR_RECEIPTS[receipt.state]);
        return this.read();
      })
    );
    this.run(
      restore ? 'Restoring in WordPress…' : 'Publishing to WordPress…',
      write,
      () => undefined,
      'The result is uncertain. Reload to check WordPress before doing anything else.'
    );
  }

  private choice(page: WebsiteOpen, changes: WebsiteChange[]) {
    return { item: this.item, chosen: changes.map(({ id, revision }) => ({ id, revision })), seen: page.draft.revision, confirm: true as const };
  }

  private validChoice(changes: WebsiteChange[]): boolean {
    return (
      changes.length > 0 && changes.length <= 200 && changes.every((row) => row.state === 'ready' && !row.reviewId && this.page()?.draft.changes.includes(row))
    );
  }

  private current(): boolean {
    return !this.busy() && !this.destroy.destroyed && this.mos.status() === 'ready' && this.mos.generation() === this.generation;
  }

  private run(label: string, request: Observable<void>, done: () => void, fallback: string): void {
    if (!this.current()) return;
    this.busy.set(label);
    this.error.set('');
    this.notice.set('');
    this.request = request.subscribe({
      next: () => {
        this.busy.set('');
        done();
      },
      error: (error: unknown) => {
        this.busy.set('');
        const failure = this.mos.failure(error, fallback);
        if (failure.status === 403 || failure.status === 401 || failure.code === 'SITE_NOT_FOUND' || failure.code === 'SITE_ITEM_NOT_FOUND') {
          this.scope.set(null);
          this.page.set(null);
        }
        if (failure.code === 'SITE_ITEM_CHANGED' || failure.code === 'SITE_REVIEW_CHANGED' || failure.status === 400) this.uncertain.set(null);
        this.stale.set(
          failure.status !== 400 && !['SITE_LINK_REFUSED', 'SITE_SHORTCODE_LOCKED', 'SITE_PART_INVALID', 'SITE_CHOICE_TOO_LARGE'].includes(failure.code)
        );
        this.error.set(WEBSITE_EDITOR_ERRORS[failure.code] ?? failure.message);
      },
    });
  }

  private matches(item: WebsiteItem): boolean {
    return item.type === this.item.type && item.id === this.item.id;
  }

  private query() {
    return { type: this.item.type, id: String(this.item.id) };
  }

  private base(): string {
    return '/site-drafts/sites/' + encodeURIComponent(this.siteId);
  }
}
