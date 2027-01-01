// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable } from '@angular/core';
import {
  MarketingOsArtifact,
  MarketingOsDeckRevision,
  MarketingOsDocumentContent,
  MarketingOsDocumentInfo,
  MarketingOsDocumentPage,
  MarketingOsPresentationList,
} from '@lfx-one/shared/interfaces';
import { isUuid } from '@lfx-one/shared/utils';
import { forkJoin, map, Observable, throwError } from 'rxjs';

import { MarketingOsService } from './marketing-os.service';

@Injectable({ providedIn: 'root' })
export class MarketingOsArtifactsService {
  private readonly workspace = inject(MarketingOsService);
  public readonly documents = computed(() => this.workspace.session()?.features?.['documents'] === true);
  public readonly presentations = computed(() => {
    const session = this.workspace.session();
    return session?.features?.['brandDecks'] === true && (session.role === 'admin' || session.role === 'marketing_admin');
  });
  public readonly listPresentations = computed(() => this.presentations() && this.workspace.session()?.features?.['creativeWork'] === true);

  public documentsPage(cursor?: string): Observable<MarketingOsDocumentPage> {
    if (!this.documents()) return this.unavailable();
    return this.workspace.get<MarketingOsDocumentPage>('/artifacts', cursor ? { cursor } : {}).pipe(
      map(({ artifacts, nextCursor }) => ({
        artifacts: artifacts.filter((row) => row.kind === 'document' && this.documentId(row.id)),
        nextCursor,
      }))
    );
  }

  public decks(): Observable<MarketingOsPresentationList> {
    if (!this.listPresentations()) return this.unavailable();
    return this.workspace.get<MarketingOsPresentationList>('/creative-work').pipe(
      map(({ work, more, unavailable }) => {
        if (unavailable.includes('deck')) throw new Error('Presentations unavailable');
        return { work: work.filter((row) => row.kind === 'deck' && isUuid(row.id)), more, unavailable };
      })
    );
  }

  public open(kind: MarketingOsArtifact['kind'], id: string): Observable<MarketingOsArtifact> {
    if (kind === 'deck') {
      if (!this.presentations() || !isUuid(id)) return this.unavailable();
      return this.workspace.get<{ revision: MarketingOsDeckRevision }>('/brand-decks/' + id).pipe(map(({ revision }) => this.presentation(id, revision)));
    }
    if (!this.documents() || !this.documentId(id)) return this.unavailable();
    const path = '/artifacts/' + id;
    return forkJoin({
      info: this.workspace.get<{ artifact: MarketingOsDocumentInfo }>(path),
      data: this.workspace.get<MarketingOsDocumentContent>(path + '/content'),
    }).pipe(
      map(({ info: { artifact }, data }) => {
        if (data.kind !== 'document' || data.artifactId !== id || typeof data.content.markdown !== 'string') throw new Error('Invalid document');
        return this.document(id, artifact, data.version.number, data.content.markdown);
      })
    );
  }

  public save(item: MarketingOsArtifact, requestId: string): Observable<MarketingOsArtifact> {
    if (!item.canEdit || !Number.isSafeInteger(item.number) || item.number < 1) return this.unavailable();
    if (item.kind === 'deck') {
      if (!this.presentations() || !isUuid(item.id)) return this.unavailable();
      const body = { requestId, from: item.number, outline: item.outline, keepsParts: true };
      return this.workspace.post<{ revision: MarketingOsDeckRevision }>('/brand-decks/' + item.id + '/revisions', body).pipe(
        map(({ revision }) => {
          if (revision.number !== item.number + 1) throw new Error('Unexpected revision');
          return this.presentation(item.id, revision);
        })
      );
    }
    if (!this.documents() || !this.documentId(item.id)) return this.unavailable();
    const headers = { 'If-Match': '"' + item.number + '"', 'Idempotency-Key': requestId };
    return this.workspace
      .put<{
        artifact: MarketingOsDocumentInfo;
        version: { number: number };
      }>('/artifacts/' + item.id + '/content', { content: { markdown: item.markdown } }, headers)
      .pipe(
        map(({ artifact, version }) => {
          if (version.number !== item.number + 1) throw new Error('Unexpected version');
          return this.document(item.id, artifact, version.number, item.markdown);
        })
      );
  }

  private documentId(id: string): boolean {
    return typeof id === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(id);
  }

  private document(id: string, info: MarketingOsDocumentInfo, number: number, markdown: string): MarketingOsArtifact {
    if (info.kind !== 'document' || info.id !== id || !Number.isSafeInteger(number) || number < 1) throw new Error('Invalid document');
    return { kind: 'document', id, number, title: info.title, canEdit: info.canEdit === true, markdown };
  }

  private presentation(id: string, { deckId, number, outline }: MarketingOsDeckRevision): MarketingOsArtifact {
    if (deckId !== id.toLowerCase() || !Number.isSafeInteger(number) || number < 1 || !outline.slides.length) throw new Error('Invalid presentation');
    return { kind: 'deck', id: deckId, number, title: outline.slides[0].heading, canEdit: this.presentations(), outline };
  }

  private unavailable(): Observable<never> {
    return throwError(() => new Error('This item is unavailable.'));
  }
}
