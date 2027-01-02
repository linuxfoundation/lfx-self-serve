// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MARKETING_OS_ERROR_MESSAGES } from '@lfx-one/shared/constants';
import {
  MarketingOsModelChoice,
  MarketingOsModelSaveRequest,
  MarketingOsModelSaveResult,
  MarketingOsModelSettings,
  MarketingOsModelTestRequest,
  MarketingOsModelTestResult,
} from '@lfx-one/shared/interfaces';
import { marketingOsHasModelSettings } from '@lfx-one/shared/utils';
import { MarketingOsService } from '@services/marketing-os.service';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiInputComponent } from '../../../../shared/uikit/input/input.component';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';
import { UiOptionComponent } from '../../../../shared/uikit/select/option.component';
import { UiSelectComponent } from '../../../../shared/uikit/select/select.component';
import { UiSpinnerComponent } from '../../../../shared/uikit/spinner/spinner.component';

/** MOS-139. The password field owns its value until the administrator explicitly tests or saves the selection. */
@Component({
  selector: 'lfx-marketing-os-model-settings',
  imports: [RouterLink, UiButtonComponent, UiInputComponent, UiNoteComponent, UiOptionComponent, UiSelectComponent, UiSpinnerComponent],
  templateUrl: './marketing-os-model-settings.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOsModelSettingsComponent {
  private readonly marketingOs = inject(MarketingOsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly keyField = viewChild<UiInputComponent>('keyField');

  protected readonly settings = signal<MarketingOsModelSettings | null>(null);
  protected readonly provider = signal<MarketingOsModelChoice['provider']>('ollama');
  protected readonly model = signal('');
  protected readonly keyReference = signal<string | null>(null);
  protected readonly pending = signal<'load' | 'test' | 'save' | null>(null);
  protected readonly error = signal('');
  protected readonly success = signal('');
  protected readonly stale = signal(false);
  protected readonly confirmDefault = signal(false);
  protected readonly openRouter = computed(() => this.settings()?.options.openrouter);
  protected readonly remote = computed(() => this.provider() === 'openrouter');
  protected readonly exact = computed(() => this.remote() && this.openRouter()?.exact === true);
  protected readonly models = computed(() => this.settings()?.options[this.provider()]?.models ?? []);
  protected readonly keyHint = computed(() => {
    if (this.openRouter()?.hasKey) return 'Leave blank to keep the saved key. A replacement is encrypted when saved.';
    if (this.openRouter()?.requiresKey) return 'Enter an OpenRouter key. Save encrypts it for this foundation.';
    return 'Leave blank to use the server key, or enter a key for this foundation.';
  });
  protected readonly current = computed(() => this.settings()?.saved ?? this.settings()?.standard);
  protected readonly usable = computed(() => {
    if (this.stale() || !this.model().trim()) return false;
    if (!this.exact() && !this.models().includes(this.model())) return false;
    if (!this.remote()) return true;
    const offer = this.openRouter();
    if (this.exact() && offer?.requiresKey && !this.keyField()?.value().trim()) return false;
    return offer?.paidCalls === 'available' && offer.keys.includes(this.keyReference() ?? '');
  });

  public constructor() {
    this.marketingOs.ended$.pipe(takeUntilDestroyed()).subscribe(() => this.clear());
    this.reload();
  }

  protected reload(): void {
    if (!marketingOsHasModelSettings(this.marketingOs.session()) || this.pending()) return;
    this.clear();
    this.pending.set('load');
    this.marketingOs
      .get<MarketingOsModelSettings>('/model-settings')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (settings) => {
          this.pending.set(null);
          this.settings.set(settings);
          const choice = settings.saved ?? settings.standard;
          this.provider.set(choice.provider);
          this.model.set(choice.model);
          this.keyReference.set(choice.keyReference);
        },
        error: (error: unknown) => this.failed(error),
      });
  }

  protected chooseProvider(provider: string | null): void {
    if ((provider !== 'openrouter' && provider !== 'ollama') || this.pending() || provider === this.provider()) return;
    this.edited();
    this.keyField()?.value.set('');
    this.provider.set(provider);
    const selected = this.current();
    const previous = selected?.provider === provider ? selected : null;
    const initial = this.exact() ? this.openRouter()?.suggestedModel : this.models()[0];
    this.model.set(previous?.model ?? initial ?? '');
    this.keyReference.set(provider === 'openrouter' ? (previous?.keyReference ?? this.openRouter()?.keys[0] ?? null) : null);
  }

  protected edited(): void {
    this.success.set('');
    if (!this.stale()) this.error.set('');
  }

  protected test(): void {
    if (!this.ready()) return;
    this.edited();
    this.pending.set('test');
    const request: MarketingOsModelTestRequest = { ...this.choice(), ...this.submittedKey() };
    this.marketingOs
      .post<MarketingOsModelTestResult>('/model-settings/test', request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.pending.set(null);
          if (result.ok === true) this.success.set('Connection verified. Save to apply this choice.');
          else this.error.set(MARKETING_OS_ERROR_MESSAGES[result.code ?? ''] ?? 'Connection failed. Check the model and key, then try again.');
        },
        error: (error: unknown) => this.failed(error),
      });
  }

  protected save(): void {
    const settings = this.settings();
    if (!settings || !this.ready()) return;
    const revision = settings.revision;
    const request: MarketingOsModelSaveRequest = this.confirmDefault()
      ? { follow: settings.standard.provider, revision }
      : { choice: this.choice(), revision, ...this.submittedKey() };
    this.edited();
    this.pending.set('save');
    this.marketingOs
      .post<MarketingOsModelSaveResult>('/model-settings', request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.pending.set(null);
          this.reload();
          this.success.set('Model settings saved.');
        },
        error: (error: unknown) => this.failed(error),
      });
  }

  private ready(): boolean {
    if (!marketingOsHasModelSettings(this.marketingOs.session()) || this.pending()) return false;
    if (this.confirmDefault()) return !this.stale();
    if (!this.usable()) return false;
    const { apiKey } = this.submittedKey();
    if (apiKey && !/^[!-~]{16,512}$/.test(apiKey)) {
      this.success.set('');
      this.error.set('Enter the full OpenRouter API key without spaces.');
      return false;
    }
    return true;
  }

  private choice(): MarketingOsModelChoice {
    return { provider: this.provider(), model: this.model().trim(), keyReference: this.keyReference() };
  }

  private submittedKey(): { apiKey?: string } {
    const apiKey = this.exact() ? this.keyField()?.value() : '';
    return apiKey ? { apiKey } : {};
  }

  private failed(error: unknown): void {
    const { code, status } = this.marketingOs.failure(error, '');
    const saving = this.pending() === 'save';
    this.pending.set(null);
    if (status === 401 || status === 403 || status === 404) this.clear();
    if (status === 409 || (saving && (!status || status >= 500))) this.stale.set(true);
    const fallback = saving ? 'Couldn’t confirm the save. Reload settings and check the current model.' : 'Couldn’t connect. Try again.';
    this.error.set(MARKETING_OS_ERROR_MESSAGES[code] ?? fallback);
  }

  private clear(): void {
    this.keyField()?.value.set('');
    this.settings.set(null);
    this.model.set('');
    this.keyReference.set(null);
    this.stale.set(false);
    this.confirmDefault.set(false);
    this.pending.set(null);
    this.edited();
  }
}
