// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { inject, Injectable, PLATFORM_ID } from '@angular/core';
import { AUDIT_DRAFT_BATCH_SIZE, AUDIT_POLL_MS } from '@lfx-one/shared/constants/marketing-os-websites-audit.constants';
import { WEBSITE_EDITOR_ERRORS } from '@lfx-one/shared/constants/marketing-os-websites-editor.constants';
import type {
  AuditSite,
  AuditCheck,
  AuditOverview,
  AuditGroup,
  AuditFix,
  AuditFinding,
  AuditAddress,
  AuditPages,
  AuditPage,
  AuditDraft,
  AuditReview,
  SiteAeoAuditReport,
  SiteDesignOverview,
  SiteDesignSystemContent,
  SiteHistoryEntry,
  SiteItemRecommendationsResult,
  SitePreviewShot,
  SiteWordPressCategory,
  SiteWordPressCreatedItem,
  SiteWordPressEditableItem,
  SiteWordPressLiveVerification,
} from '@lfx-one/shared/interfaces/marketing-os-websites-audit.interface';
import { MarketingOsService } from '@services/marketing-os.service';
import { EMPTY, expand, map, switchMap, of, Observable, timer } from 'rxjs';

/** The shell owns the session. Keep every request on its account and generation. */
@Injectable()
export class AuditService {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  public readonly mos = inject(MarketingOsService);

  public sites() {
    return this.mos.get<{ sites: AuditSite[] }>('/site-checks/sites').pipe(map(({ sites }) => sites));
  }

  public reviews() {
    return this.mos.get<{ items: AuditReview[] }>('/site-drafts/reviews').pipe(map(({ items }) => items));
  }

  public overview(site: AuditSite): Observable<AuditOverview> {
    return this.readOverview(site).pipe(
      expand((data) => (data.running && this.browser ? timer(AUDIT_POLL_MS).pipe(switchMap(() => this.readOverview(site))) : EMPTY))
    );
  }

  public overviewOnce(site: AuditSite): Observable<AuditOverview> {
    return this.readOverview(site);
  }

  public pollRunningOverview(site: AuditSite): Observable<AuditOverview> {
    return this.browser ? timer(AUDIT_POLL_MS).pipe(switchMap(() => this.overview(site))) : EMPTY;
  }

  public change(site: AuditSite, running: AuditCheck | null, requestId: string) {
    const call = running
      ? this.mos.post<{ check: AuditCheck }>('/site-checks/checks/' + running.id + '/stop', {})
      : this.mos.post<{ check: AuditCheck }>('/site-checks/sites/' + site.id, { requestId });
    return call.pipe(map(({ check }) => this.verify(check, site)));
  }

  public check(site: AuditSite, id: string) {
    return this.mos.get<{ check: AuditCheck }>('/site-checks/checks/' + id).pipe(
      map(({ check }) => {
        if (check.id !== id || !check.result) throw new Error('No report');
        return this.verify(check, site);
      })
    );
  }

  public groups(id: string) {
    return this.mos.get<{ groups: AuditGroup[] }>('/site-checks/checks/' + id + '/findings').pipe(map(({ groups }) => groups));
  }

  public fixes(id: string) {
    return this.mos.get<{ fixes: AuditFix[] }>('/site-checks/checks/' + id + '/fixes').pipe(map(({ fixes }) => fixes));
  }

  public findings(id: string, rule: string, after: number) {
    return this.mos
      .get<{ findings: AuditFinding[] }>('/site-checks/checks/' + id + '/findings/' + encodeURIComponent(rule), { after: String(after) })
      .pipe(map(({ findings }) => findings));
  }

  public addresses(id: string, unread: boolean, after: number) {
    return this.mos
      .get<{ addresses: AuditAddress[] }>('/site-checks/checks/' + id + '/addresses', { after: String(after), unread: unread ? '1' : '0' })
      .pipe(map(({ addresses }) => addresses));
  }

  public draft(site: AuditSite) {
    return this.mos.get<AuditDraft>('/site-drafts/sites/' + site.id).pipe(
      map((draft) => {
        if (draft.siteId !== site.id || draft.site.address !== site.address || !draft.canEdit) throw new Error('No draft access');
        return draft;
      })
    );
  }

  public pageFailure(error: unknown, fallback: string, preserveMessage = true): string {
    const failure = this.mos.failure(error, fallback);
    if (failure.code === 'SITE_REST_UNAVAILABLE') return WEBSITE_EDITOR_ERRORS[failure.code] ?? fallback;
    return preserveMessage ? failure.message : fallback;
  }

  public pages(site: AuditSite, page: number, search = '') {
    return this.mos.get<AuditPages>('/site-drafts/sites/' + site.id + '/items', { type: 'page', page: String(page), search });
  }

  public posts(site: AuditSite, page: number, search = '') {
    return this.mos.get<AuditPages>('/site-drafts/sites/' + site.id + '/items', { type: 'post', page: String(page), search });
  }

  public preview(site: AuditSite, refresh = false, pagePath = '/', source: 'public' | 'dev' = 'public') {
    const query: Record<string, string> = {};
    if (refresh) query['refresh'] = '1';
    if (pagePath && pagePath !== '/') query['path'] = pagePath;
    if (source === 'dev') query['source'] = 'dev';
    return this.mos.get<{ preview: SitePreviewShot }>('/site-checks/sites/' + site.id + '/preview', query).pipe(map(({ preview }) => preview));
  }

  public aeo(site: AuditSite) {
    return this.mos.get<{ aeo: SiteAeoAuditReport }>('/site-checks/sites/' + site.id + '/aeo').pipe(map(({ aeo }) => aeo));
  }

  public design(site: AuditSite) {
    return this.mos.get<{ design: SiteDesignOverview }>('/site-checks/sites/' + site.id + '/design').pipe(map(({ design }) => design));
  }

  public extractDesign(site: AuditSite) {
    return this.mos.post<{ design: SiteDesignOverview }>('/site-checks/sites/' + site.id + '/design/extract', {}).pipe(map(({ design }) => design));
  }

  public saveDesign(site: AuditSite, content: SiteDesignSystemContent, summary: string) {
    return this.mos
      .post<{ design: SiteDesignOverview }>('/site-checks/sites/' + site.id + '/design/save', { content, summary })
      .pipe(map(({ design }) => design));
  }

  public restoreDesign(site: AuditSite, version: number) {
    return this.mos.post<{ design: SiteDesignOverview }>('/site-checks/sites/' + site.id + '/design/restore', { version }).pipe(map(({ design }) => design));
  }

  public categories(devSite: AuditSite) {
    return this.mos.get<{ categories: SiteWordPressCategory[] }>('/site-drafts/sites/' + devSite.id + '/categories').pipe(map(({ categories }) => categories));
  }

  public editableItem(devSite: AuditSite, type: 'page' | 'post', id: number) {
    return this.mos
      .get<{ item: SiteWordPressEditableItem }>('/site-drafts/sites/' + devSite.id + '/item', { type, id: String(id) })
      .pipe(map(({ item }) => item));
  }

  public createItem(
    devSite: AuditSite,
    payload: {
      requestId: string;
      type: 'page' | 'post';
      title: string;
      content: string;
      slug?: string;
      excerpt?: string;
      status: 'draft' | 'publish';
      categories?: number[];
      featuredMedia?: number | null;
      confirm?: boolean;
    }
  ) {
    return this.mos.post<{ item: SiteWordPressCreatedItem }>('/site-drafts/sites/' + devSite.id + '/create', payload).pipe(map(({ item }) => item));
  }

  public updateItem(
    devSite: AuditSite,
    payload: {
      type: 'page' | 'post';
      id: number;
      title?: string;
      content?: string;
      slug?: string;
      excerpt?: string;
      status?: 'draft' | 'publish';
      categories?: number[];
      featuredMedia?: number | null;
      expectedVersion?: string;
      confirm?: boolean;
    }
  ) {
    return this.mos.post<{ item: SiteWordPressCreatedItem }>('/site-drafts/sites/' + devSite.id + '/update-item', payload).pipe(map(({ item }) => item));
  }

  public recommendItem(
    devSite: AuditSite,
    payload: {
      type: 'page' | 'post';
      title: string;
      slug: string;
      excerpt: string;
      content: string;
      categories?: string[];
      siteName?: string;
      siteUrl?: string;
    }
  ) {
    return this.mos.post<SiteItemRecommendationsResult>('/site-drafts/sites/' + devSite.id + '/recommend-item', payload);
  }

  public verifyLive(devSite: AuditSite, payload: { url: string; expectedTitle?: string; expectedDescription?: string }) {
    return this.mos
      .post<{ verification: SiteWordPressLiveVerification }>('/site-drafts/sites/' + devSite.id + '/verify-live', payload)
      .pipe(map(({ verification }) => verification));
  }

  public mediaLibrary(devSite: AuditSite, search = '', page = 1) {
    return this.mos.get<{ rows: { id: number; name: string; alt: string; url: string }[]; more: boolean }>('/site-drafts/sites/' + devSite.id + '/media', {
      search,
      page: String(page),
    });
  }

  public history(devSite: AuditSite) {
    return this.mos.get<{ entries: SiteHistoryEntry[] }>('/site-drafts/sites/' + devSite.id + '/history').pipe(map(({ entries }) => entries));
  }

  /** A public URL is evidence, never a destination or an editor ID. Compare paths only across the assigned pair. */
  public match(publicSite: AuditSite, development: AuditSite, url: string): Observable<AuditPage | null> {
    if (!development.canEdit || publicSite.draftSiteId !== development.id || !URL.canParse(url)) return of(null);
    const target = new URL(url);
    if (target.origin !== new URL(publicSite.address).origin || target.search || target.username || target.password) return of(null);
    return this.findPath(development, target.pathname, 1);
  }

  private readOverview(site: AuditSite) {
    return this.mos.get<AuditOverview>('/site-checks/sites/' + site.id).pipe(
      map((data) => {
        if (data.site.id !== site.id || data.site.address !== site.address || !data.approved) throw new Error('Website unavailable');
        for (const check of [data.running, data.last, data.unscored]) {
          if (check) this.verify(check, site);
        }
        return data;
      })
    );
  }

  private findPath(site: AuditSite, path: string, page: number): Observable<AuditPage | null> {
    return this.pages(site, page).pipe(
      switchMap(({ rows, total }) => {
        const found = rows.find((row) => row.type === 'page' && row.path === path && Number.isSafeInteger(row.id) && row.id > 0);
        if (found || !rows.length || page * AUDIT_DRAFT_BATCH_SIZE >= total || page >= 1000) return of(found ?? null);
        return this.findPath(site, path, page + 1);
      })
    );
  }

  private verify(check: AuditCheck, site: AuditSite) {
    if (check.siteId !== site.id || check.home !== site.address) throw new Error('Wrong website');
    return check;
  }
}
