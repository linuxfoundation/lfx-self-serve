// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MarketingOsFailure, MarketingOsUserConnection } from '@lfx-one/shared/interfaces';
import { marketingOsCanAccessAdmin } from '@lfx-one/shared/utils';
import { MarketingOsService } from '@services/marketing-os.service';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '../../../../shared/uikit/empty-state/empty-state.component';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';
import { UiSpinnerComponent } from '../../../../shared/uikit/spinner/spinner.component';

/** User-facing Connections screen: LFX Data (MCP) user-delegated auth + personal OAuth & foundation services. */
@Component({
  selector: 'lfx-marketing-os-connections',
  imports: [UiBadgeComponent, UiButtonComponent, UiEmptyStateComponent, UiNoteComponent, UiSpinnerComponent],
  templateUrl: './marketing-os-connections.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOsConnectionsComponent {
  private readonly marketingOs = inject(MarketingOsService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly connections = signal<MarketingOsUserConnection[] | null>(null);
  protected readonly loading = signal(false);
  protected readonly busyKey = signal<string | null>(null);
  protected readonly failure = signal<MarketingOsFailure | null>(null);
  protected readonly notice = signal('');

  protected readonly isAdmin = computed(() => marketingOsCanAccessAdmin(this.marketingOs.session()));
  protected readonly connectedList = computed(() => (this.connections() ?? []).filter((c) => c.connected));
  protected readonly availableList = computed(() => (this.connections() ?? []).filter((c) => !c.connected));

  public constructor() {
    this.marketingOs.ended$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.connections.set(null);
      this.failure.set(null);
      this.notice.set('');
    });
    this.load();
  }

  protected load(): void {
    if (this.loading()) return;
    this.loading.set(true);
    this.failure.set(null);
    this.marketingOs
      .get<{ connections: MarketingOsUserConnection[] }>('/connections')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ connections }) => {
          this.connections.set(connections);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.failure.set(this.marketingOs.failure(error, 'Connections couldn’t be loaded.'));
        },
      });
  }

  protected toggle(item: MarketingOsUserConnection): void {
    if (this.busyKey() || item.authKind !== 'user-oauth') return;
    const next = !item.connected;
    this.busyKey.set(item.key);
    this.failure.set(null);
    this.notice.set('');
    this.marketingOs
      .post<{ key: string; connected: boolean }>(`/connections/${encodeURIComponent(item.key)}/toggle`, { connected: next })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busyKey.set(null);
          this.notice.set(next ? `Connected ${item.name} for your account.` : `Disconnected ${item.name}.`);
          this.load();
        },
        error: (error: unknown) => {
          this.busyKey.set(null);
          this.failure.set(this.marketingOs.failure(error, `Couldn’t update ${item.name}.`));
        },
      });
  }

  protected testConnection(item: MarketingOsUserConnection): void {
    if (this.busyKey()) return;
    this.busyKey.set(item.key);
    this.failure.set(null);
    this.notice.set('');
    this.marketingOs
      .post<{ ok: boolean; detail: string }>(`/connections/${encodeURIComponent(item.key)}/test`, {})
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.busyKey.set(null);
          if (res.ok) this.notice.set(`${item.name}: ${res.detail}`);
          else this.failure.set({ code: 'CONNECTION_TEST_FAILED', message: `${item.name}: ${res.detail}`, status: 400 });
        },
        error: (error: unknown) => {
          this.busyKey.set(null);
          this.failure.set(this.marketingOs.failure(error, `Couldn’t test ${item.name}.`));
        },
      });
  }

  protected authBadge(kind: MarketingOsUserConnection['authKind']): string {
    if (kind === 'user-oidc') return 'Uses your LFX permissions';
    if (kind === 'user-oauth') return 'Personal account';
    if (kind === 'url-mcp') return 'Custom MCP';
    return 'Foundation connection';
  }
}
