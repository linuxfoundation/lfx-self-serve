// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import type {
  MarketingOsPlanCatalog,
  MarketingOsPlanCommand,
  MarketingOsPlanDocument,
  MarketingOsPlanSource,
  MarketingOsPlanSuggestion,
} from '@lfx-one/shared/interfaces/marketing-os-plans.interface';
import { isUuid } from '@lfx-one/shared/utils';
import { map, Observable, throwError } from 'rxjs';

import { MarketingOsService } from './marketing-os.service';

/** The host owns the project and current account grant. Never cache private plan text in the service. */
@Injectable({ providedIn: 'root' })
export class MarketingOsPlansService {
  private readonly workspace = inject(MarketingOsService);

  public list(): Observable<MarketingOsPlanCatalog> {
    return this.workspace
      .get<MarketingOsPlanCatalog>('/plans')
      .pipe(map((catalog) => ({ ...catalog, plans: catalog.plans.filter((plan) => isUuid(plan.id)) })));
  }

  public open(id: string): Observable<MarketingOsPlanDocument> {
    if (!isUuid(id)) return this.invalid();
    return this.workspace.get('/plans/' + id);
  }

  public create(requestId: string, name: string, brief: string): Observable<MarketingOsPlanDocument> {
    return this.workspace.post('/plans', { requestId, setup: { name, brief, period: { kind: 'Open-ended', start: null, end: null }, references: [] } });
  }

  public save(doc: MarketingOsPlanDocument, requestId: string, command: MarketingOsPlanCommand): Observable<MarketingOsPlanDocument> {
    if (!isUuid(doc.plan.id) || !doc.owner || !doc.canEdit || doc.plan.status === 'Archived') return this.invalid();
    return this.workspace.post('/plans/' + doc.plan.id + '/save', { requestId, expectedRevision: doc.plan.revision, command });
  }

  public share(doc: MarketingOsPlanDocument, audience: 'private' | 'foundation'): Observable<MarketingOsPlanDocument> {
    if (!isUuid(doc.plan.id) || !doc.owner || !doc.canEdit) return this.invalid();
    return this.workspace.post('/plans/' + doc.plan.id + '/share', {
      expectedRevision: doc.plan.revision,
      previous: doc.sharedRevision,
      audience,
      confirm: true,
    });
  }

  public source(doc: MarketingOsPlanDocument, id: string): Observable<MarketingOsPlanSource> {
    if (!isUuid(doc.plan.id) || !isUuid(id) || !doc.owner || !doc.canEdit || !doc.sources?.materials.some((row) => row.id === id)) return this.invalid();
    return this.workspace.get('/plans/' + doc.plan.id + '/materials/' + id + '/slides');
  }

  public suggestions(doc: MarketingOsPlanDocument): Observable<MarketingOsPlanSuggestion[]> {
    if (!isUuid(doc.plan.id) || !doc.owner || !doc.canEdit) return this.invalid();
    return this.workspace
      .get<{ turns: MarketingOsPlanSuggestion[] }>('/plans/' + doc.plan.id + '/conversation')
      .pipe(map(({ turns }) => turns.filter((turn) => isUuid(turn.id) && turn.state === 'done' && turn.disposition === null && turn.proposals.length > 0)));
  }

  public decline(doc: MarketingOsPlanDocument, turn: string): Observable<MarketingOsPlanSuggestion> {
    if (!isUuid(doc.plan.id) || !isUuid(turn) || !doc.owner || !doc.canEdit) return this.invalid();
    return this.workspace.post('/plans/' + doc.plan.id + '/conversation/' + turn + '/decline', {});
  }

  private invalid(): Observable<never> {
    return throwError(() => new Error('Reopen the plan to check your access.'));
  }
}
