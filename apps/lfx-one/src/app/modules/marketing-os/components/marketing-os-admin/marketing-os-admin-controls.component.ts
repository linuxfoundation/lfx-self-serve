// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  MarketingOsApprovalRule,
  MarketingOsBoundariesPolicy,
  MarketingOsComputer,
  MarketingOsCredential,
  MarketingOsEmailSettings,
  MarketingOsFailure,
  MarketingOsPlugin,
  MarketingOsSkill,
} from '@lfx-one/shared/interfaces';
import { MarketingOsService } from '@services/marketing-os.service';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiCheckboxComponent } from '../../../../shared/uikit/checkbox/checkbox.component';
import { UiEmptyStateComponent } from '../../../../shared/uikit/empty-state/empty-state.component';
import { UiInputComponent } from '../../../../shared/uikit/input/input.component';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';
import { UiOptionComponent } from '../../../../shared/uikit/select/option.component';
import { UiSelectComponent } from '../../../../shared/uikit/select/select.component';
import { UiSpinnerComponent } from '../../../../shared/uikit/spinner/spinner.component';

/** Admin -> Credentials (keys & tokens; secret is never shown after save). */
@Component({
  selector: 'lfx-marketing-os-admin-credentials',
  imports: [
    DatePipe,
    UiBadgeComponent,
    UiButtonComponent,
    UiEmptyStateComponent,
    UiInputComponent,
    UiNoteComponent,
    UiOptionComponent,
    UiSelectComponent,
    UiSpinnerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './marketing-os-admin-credentials.component.html',
})
export class MarketingOsAdminCredentialsComponent {
  private readonly marketingOs = inject(MarketingOsService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly credentials = signal<MarketingOsCredential[] | null>(null);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly adding = signal(false);
  protected readonly provider = signal('');
  protected readonly kind = signal<MarketingOsCredential['kind']>('api_key');
  protected readonly keyId = signal('');
  protected readonly secret = signal('');
  protected readonly failure = signal<MarketingOsFailure | null>(null);
  protected readonly notice = signal('');

  public constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.marketingOs
      .get<{ credentials: MarketingOsCredential[] }>('/admin/controls/credentials')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ credentials }) => {
          this.credentials.set(credentials);
          this.loading.set(false);
        },
        error: (e: unknown) => {
          this.loading.set(false);
          this.failure.set(this.marketingOs.failure(e, 'Couldn’t load credentials.'));
        },
      });
  }

  protected save(): void {
    if (!this.provider().trim() || !this.keyId().trim() || this.secret().length < 4) {
      this.failure.set({ code: 'INVALID', message: 'Enter provider, key reference ID, and secret (at least 4 characters).', status: 400 });
      return;
    }
    this.busy.set(true);
    this.failure.set(null);
    this.marketingOs
      .post('/admin/controls/credentials', { provider: this.provider().trim(), kind: this.kind(), keyId: this.keyId().trim(), secret: this.secret() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.adding.set(false);
          this.provider.set('');
          this.keyId.set('');
          this.secret.set('');
          this.notice.set('Credential saved. Its secret will not be shown again.');
          this.load();
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.failure.set(this.marketingOs.failure(e, 'Couldn’t save credential.'));
        },
      });
  }

  protected revoke(id: string): void {
    this.busy.set(true);
    this.marketingOs
      .post(`/admin/controls/credentials/${id}/revoke`, {})
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.notice.set('Credential revoked.');
          this.load();
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.failure.set(this.marketingOs.failure(e, 'Couldn’t revoke credential.'));
        },
      });
  }
}

/** Admin -> Boundaries (things no Bot may ever do + Enforce / Dry-run toggle). */
@Component({
  selector: 'lfx-marketing-os-admin-boundaries',
  imports: [
    UiBadgeComponent,
    UiButtonComponent,
    UiEmptyStateComponent,
    UiInputComponent,
    UiNoteComponent,
    UiOptionComponent,
    UiSelectComponent,
    UiSpinnerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './marketing-os-admin-boundaries.component.html',
})
export class MarketingOsAdminBoundariesComponent {
  private readonly marketingOs = inject(MarketingOsService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly policy = signal<MarketingOsBoundariesPolicy | null>(null);
  protected readonly adding = signal(false);
  protected readonly busy = signal(false);
  protected readonly label = signal('');
  protected readonly category = signal<'websites' | 'email' | 'files' | 'network' | 'custom'>('websites');
  protected readonly expression = signal('');
  protected readonly testTool = signal('wordpress.publish');
  protected readonly testResult = signal<{ allowed: boolean; mode: string; reason: string | null } | null>(null);
  protected readonly failure = signal<MarketingOsFailure | null>(null);

  public constructor() {
    this.load();
  }

  protected load(): void {
    this.marketingOs
      .get<MarketingOsBoundariesPolicy>('/admin/controls/boundaries')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (p) => this.policy.set(p),
        error: (e: unknown) => this.failure.set(this.marketingOs.failure(e, 'Couldn’t load boundaries.')),
      });
  }

  protected toggleMode(): void {
    const current = this.policy();
    if (!current || this.busy()) return;
    const next = current.mode === 'enforce' ? 'dry-run' : 'enforce';
    this.busy.set(true);
    this.marketingOs
      .put<MarketingOsBoundariesPolicy>('/admin/controls/boundaries/mode', { mode: next })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (p) => {
          this.policy.set(p);
          this.busy.set(false);
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.failure.set(this.marketingOs.failure(e, 'Couldn’t update mode.'));
        },
      });
  }

  protected addRule(): void {
    if (!this.label().trim() || !this.expression().trim()) return;
    this.busy.set(true);
    this.marketingOs
      .post<MarketingOsBoundariesPolicy>('/admin/controls/boundaries/rules', {
        label: this.label().trim(),
        category: this.category(),
        expression: this.expression().trim(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (p) => {
          this.policy.set(p);
          this.label.set('');
          this.expression.set('');
          this.adding.set(false);
          this.busy.set(false);
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.failure.set(this.marketingOs.failure(e, 'Couldn’t add rule.'));
        },
      });
  }

  protected removeRule(id: string): void {
    this.busy.set(true);
    this.marketingOs
      .post<MarketingOsBoundariesPolicy>(`/admin/controls/boundaries/rules/${id}/remove`, {})
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (p) => {
          this.policy.set(p);
          this.busy.set(false);
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.failure.set(this.marketingOs.failure(e, 'Couldn’t remove rule.'));
        },
      });
  }

  protected runBoundaryTest(): void {
    const tool = this.testTool().trim();
    if (!tool || this.busy()) return;
    this.busy.set(true);
    this.testResult.set(null);
    this.marketingOs
      .post<{ allowed: boolean; mode: string; reason: string | null }>('/admin/controls/boundaries/test', { tool })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.testResult.set(res);
          this.busy.set(false);
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.failure.set(this.marketingOs.failure(e, 'Couldn’t evaluate boundary test.'));
        },
      });
  }
}

/** Admin -> Approvals (what members' Bots must ask before they act). */
@Component({
  selector: 'lfx-marketing-os-admin-approvals',
  imports: [UiBadgeComponent, UiButtonComponent, UiEmptyStateComponent, UiNoteComponent, UiSpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './marketing-os-admin-approvals.component.html',
})
export class MarketingOsAdminApprovalsComponent {
  private readonly marketingOs = inject(MarketingOsService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly rules = signal<MarketingOsApprovalRule[] | null>(null);
  protected readonly busyIds = signal<ReadonlySet<string>>(new Set());
  protected readonly failure = signal<MarketingOsFailure | null>(null);

  public constructor() {
    this.load();
  }

  protected isBusy(id: string): boolean {
    return this.busyIds().has(id);
  }

  protected load(): void {
    this.marketingOs
      .get<{ rules: MarketingOsApprovalRule[] }>('/admin/controls/approvals')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ rules }) => this.rules.set(rules),
        error: (e: unknown) => this.failure.set(this.marketingOs.failure(e, 'Couldn’t load approval rules.')),
      });
  }

  protected toggle(rule: MarketingOsApprovalRule): void {
    if (this.isBusy(rule.id)) return;
    this.busyIds.update((prev) => new Set(prev).add(rule.id));
    this.marketingOs
      .patch<{ rule: MarketingOsApprovalRule }>(`/admin/controls/approvals/${rule.id}`, { enabled: !rule.enabled })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ rule: updated }) => {
          this.rules.update((list) => (list ?? []).map((r) => (r.id === updated.id ? updated : r)));
          this.clearBusy(rule.id);
        },
        error: (e: unknown) => {
          this.clearBusy(rule.id);
          this.failure.set(this.marketingOs.failure(e, 'Couldn’t update approval rule.'));
        },
      });
  }

  private clearBusy(id: string): void {
    this.busyIds.update((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }
}

/** Admin -> Email (outgoing email for approval notices). */
@Component({
  selector: 'lfx-marketing-os-admin-email',
  imports: [UiButtonComponent, UiCheckboxComponent, UiInputComponent, UiNoteComponent, UiSpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './marketing-os-admin-email.component.html',
})
export class MarketingOsAdminEmailComponent {
  private readonly marketingOs = inject(MarketingOsService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly loaded = signal(false);
  protected readonly saving = signal(false);
  protected readonly enabled = signal(false);
  protected readonly smtpHost = signal('');
  protected readonly smtpPort = signal('587');
  protected readonly fromAddress = signal('');
  protected readonly credentialKeyId = signal('');
  protected readonly notifyApprovals = signal(true);
  protected readonly notifyDigest = signal(false);
  protected readonly notice = signal('');
  protected readonly testing = signal(false);
  protected readonly failure = signal<MarketingOsFailure | null>(null);

  public constructor() {
    this.marketingOs
      .get<{ email: MarketingOsEmailSettings }>('/admin/controls/email')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ email }) => {
          this.enabled.set(email.enabled);
          this.smtpHost.set(email.smtpHost);
          this.smtpPort.set(String(email.smtpPort));
          this.fromAddress.set(email.fromAddress);
          this.credentialKeyId.set(email.credentialKeyId ?? '');
          this.notifyApprovals.set(email.notifyApprovals);
          this.notifyDigest.set(email.notifyDigest);
          this.loaded.set(true);
        },
        error: (e: unknown) => this.failure.set(this.marketingOs.failure(e, 'Couldn’t load email settings.')),
      });
  }

  protected save(): void {
    const portText = this.smtpPort().trim();
    const port = Number(portText);
    if (!/^\d{1,5}$/.test(portText) || !Number.isInteger(port) || port < 1 || port > 65535) {
      this.notice.set('');
      this.failure.set({ code: 'INVALID_SMTP_PORT', message: 'Enter a valid SMTP port between 1 and 65535.', status: 400 });
      return;
    }
    this.saving.set(true);
    this.notice.set('');
    this.failure.set(null);
    this.marketingOs
      .put('/admin/controls/email', {
        enabled: this.enabled(),
        smtpHost: this.smtpHost().trim(),
        smtpPort: port,
        fromAddress: this.fromAddress().trim(),
        credentialKeyId: this.credentialKeyId().trim() || null,
        notifyApprovals: this.notifyApprovals(),
        notifyDigest: this.notifyDigest(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.notice.set('Email settings saved.');
        },
        error: (e: unknown) => {
          this.saving.set(false);
          this.failure.set(this.marketingOs.failure(e, 'Couldn’t save email settings.'));
        },
      });
  }

  protected sendTest(): void {
    if (this.testing() || this.saving()) return;
    this.testing.set(true);
    this.notice.set('');
    this.failure.set(null);
    this.marketingOs
      .post<{ ok: boolean; detail: string }>('/admin/controls/email/test', {})
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.testing.set(false);
          if (res.ok) this.notice.set(`Test email sent (${res.detail}).`);
          else this.failure.set({ code: 'SMTP_TEST_FAILED', message: res.detail, status: 400 });
        },
        error: (e: unknown) => {
          this.testing.set(false);
          this.failure.set(this.marketingOs.failure(e, 'Couldn’t send test email.'));
        },
      });
  }
}

/** Admin -> Computers (isolated per-foundation Bot Sandboxes). */
@Component({
  selector: 'lfx-marketing-os-admin-computers',
  imports: [DatePipe, UiBadgeComponent, UiButtonComponent, UiInputComponent, UiNoteComponent, UiSpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './marketing-os-admin-computers.component.html',
})
export class MarketingOsAdminComputersComponent {
  private readonly marketingOs = inject(MarketingOsService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly computers = signal<MarketingOsComputer[] | null>(null);
  protected readonly adding = signal(false);
  protected readonly busy = signal(false);
  protected readonly name = signal('');
  protected readonly endpoint = signal('');
  protected readonly probeNotice = signal('');
  protected readonly failure = signal<MarketingOsFailure | null>(null);

  public constructor() {
    this.load();
  }

  protected load(): void {
    this.marketingOs
      .get<{ computers: MarketingOsComputer[] }>('/admin/controls/computers')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ computers }) => this.computers.set(computers),
        error: (e: unknown) => this.failure.set(this.marketingOs.failure(e, 'Couldn’t load computers.')),
      });
  }

  protected register(): void {
    if (!this.name().trim() || !this.endpoint().trim()) return;
    this.busy.set(true);
    this.marketingOs
      .post('/admin/controls/computers', { name: this.name().trim(), endpoint: this.endpoint().trim(), egressMode: 'restricted' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.adding.set(false);
          this.name.set('');
          this.endpoint.set('');
          this.load();
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.failure.set(this.marketingOs.failure(e, 'Couldn’t register computer.'));
        },
      });
  }

  protected toggleStatus(comp: MarketingOsComputer): void {
    this.busy.set(true);
    this.marketingOs
      .patch(`/admin/controls/computers/${comp.id}`, { status: comp.status === 'online' ? 'paused' : 'online' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.load();
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.failure.set(this.marketingOs.failure(e, 'Couldn’t update computer.'));
        },
      });
  }

  protected checkHealth(comp: MarketingOsComputer): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.probeNotice.set('');
    this.failure.set(null);
    this.marketingOs
      .post<{ computer: MarketingOsComputer; probe: { ok: boolean; status: string; latencyMs: number; detail: string } }>(
        `/admin/controls/computers/${comp.id}/probe`,
        {}
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ probe }) => {
          this.busy.set(false);
          if (probe.ok) {
            this.probeNotice.set(`${comp.name}: ${probe.status} (${probe.detail}, ${probe.latencyMs}ms).`);
          } else {
            this.failure.set({
              code: 'COMPUTER_PROBE_FAILED',
              message: `${comp.name}: ${probe.status} (${probe.detail}).`,
              status: 400,
            });
          }
          this.load();
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.failure.set(this.marketingOs.failure(e, 'Health check failed.'));
        },
      });
  }
}

/** Admin -> Plugins (connected services, MCP servers & Bot grants). */
@Component({
  selector: 'lfx-marketing-os-admin-plugins',
  imports: [UiBadgeComponent, UiButtonComponent, UiInputComponent, UiNoteComponent, UiSpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './marketing-os-admin-plugins.component.html',
})
export class MarketingOsAdminPluginsComponent {
  private readonly marketingOs = inject(MarketingOsService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly plugins = signal<MarketingOsPlugin[] | null>(null);
  protected readonly enabledPlugins = computed(() => (this.plugins() ?? []).filter((p) => p.enabled));
  protected readonly disabledPlugins = computed(() => (this.plugins() ?? []).filter((p) => !p.enabled));
  protected readonly adding = signal(false);
  protected readonly busy = signal(false);
  protected readonly key = signal('');
  protected readonly name = signal('');
  protected readonly endpointUrl = signal('');
  protected readonly description = signal('');
  protected readonly notice = signal('');
  protected readonly failure = signal<MarketingOsFailure | null>(null);

  public constructor() {
    this.load();
  }

  protected load(): void {
    this.marketingOs
      .get<{ plugins: MarketingOsPlugin[] }>('/admin/controls/plugins')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ plugins }) => this.plugins.set(plugins),
        error: (e: unknown) => this.failure.set(this.marketingOs.failure(e, 'Couldn’t load plugins.')),
      });
  }

  protected toggle(plugin: MarketingOsPlugin): void {
    this.busy.set(true);
    this.marketingOs
      .patch(`/admin/controls/plugins/${encodeURIComponent(plugin.key)}`, {
        enabled: !plugin.enabled,
        ...(!plugin.enabled && plugin.grantedBots.length === 0 ? { grantedBots: ['general-assistant'] } : {}),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.notice.set(`${plugin.name} ${plugin.enabled ? 'disabled' : 'enabled'}.`);
          this.load();
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.failure.set(this.marketingOs.failure(e, 'Couldn’t update plugin.'));
        },
      });
  }

  protected addMcp(): void {
    if (!this.key().trim() || !this.name().trim() || !this.endpointUrl().trim()) return;
    this.busy.set(true);
    this.marketingOs
      .post('/admin/controls/plugins', {
        key: this.key().trim().toLowerCase(),
        name: this.name().trim(),
        endpointUrl: this.endpointUrl().trim(),
        description: this.description().trim(),
        grantedBots: ['general-assistant'],
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.adding.set(false);
          this.key.set('');
          this.name.set('');
          this.endpointUrl.set('');
          this.description.set('');
          this.notice.set('MCP server added.');
          this.load();
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.failure.set(this.marketingOs.failure(e, 'Couldn’t add MCP server.'));
        },
      });
  }

  protected syncTools(plugin: MarketingOsPlugin): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.notice.set('');
    this.failure.set(null);
    this.marketingOs
      .post<{ ok: boolean; tools: string[]; latencyMs: number; detail: string }>(`/admin/controls/plugins/${encodeURIComponent(plugin.key)}/probe`, {})
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.busy.set(false);
          if (res.ok) this.notice.set(`${plugin.name}: ${res.detail} (${res.latencyMs}ms).`);
          else this.failure.set({ code: 'MCP_PROBE_FAILED', message: `${plugin.name}: ${res.detail}`, status: 400 });
          this.load();
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.failure.set(this.marketingOs.failure(e, `Couldn’t probe ${plugin.name}.`));
        },
      });
  }
}

/** Admin -> Skills (named instructions anybody can run with /). */
@Component({
  selector: 'lfx-marketing-os-admin-skills',
  imports: [UiBadgeComponent, UiButtonComponent, UiInputComponent, UiNoteComponent, UiSpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './marketing-os-admin-skills.component.html',
})
export class MarketingOsAdminSkillsComponent {
  private readonly marketingOs = inject(MarketingOsService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly skills = signal<MarketingOsSkill[] | null>(null);
  protected readonly adding = signal(false);
  protected readonly busy = signal(false);
  protected readonly slug = signal('');
  protected readonly name = signal('');
  protected readonly description = signal('');
  protected readonly failure = signal<MarketingOsFailure | null>(null);

  public constructor() {
    this.load();
  }

  protected load(): void {
    this.marketingOs
      .get<{ skills: MarketingOsSkill[] }>('/admin/controls/skills')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ skills }) => this.skills.set(skills),
        error: (e: unknown) => this.failure.set(this.marketingOs.failure(e, 'Couldn’t load skills.')),
      });
  }

  protected create(): void {
    if (!this.slug().trim() || !this.name().trim()) return;
    this.busy.set(true);
    this.marketingOs
      .post('/admin/controls/skills', { slug: this.slug().trim().toLowerCase(), name: this.name().trim(), description: this.description().trim() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.adding.set(false);
          this.slug.set('');
          this.name.set('');
          this.description.set('');
          this.load();
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.failure.set(this.marketingOs.failure(e, 'Couldn’t create skill.'));
        },
      });
  }

  protected toggle(skill: MarketingOsSkill): void {
    this.busy.set(true);
    this.marketingOs
      .patch(`/admin/controls/skills/${skill.id}`, { enabled: !skill.enabled })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.load();
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.failure.set(this.marketingOs.failure(e, 'Couldn’t update skill.'));
        },
      });
  }
}
