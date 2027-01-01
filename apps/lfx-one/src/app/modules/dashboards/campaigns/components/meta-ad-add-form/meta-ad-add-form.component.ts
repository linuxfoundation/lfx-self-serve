// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, Injector, input, OnInit, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { CheckboxComponent } from '@components/checkbox/checkbox.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { SelectComponent } from '@components/select/select.component';
import { TextareaComponent } from '@components/textarea/textarea.component';
import { EMPTY_META_AD_ADD_DRAFT, META_AD_ADD_NOTE, META_AD_ADD_PAUSED_NOTE } from '@lfx-one/shared/constants';
import type { MetaAdAddContent, MetaAdAddFieldErrors, MetaAdAddMedia, MetaAdAddOption, MetaAdDisplayRow } from '@lfx-one/shared/interfaces';
import {
  metaAdAddConfirmation,
  metaAdAddContentFromDraft,
  metaAdAddDraftErrors,
  metaAdAddDraftFromContent,
  metaAdAddErrorSummary,
  metaAdAddFileOptions,
  metaAdAddReplaceOptions,
} from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';
import { map, startWith } from 'rxjs';

/**
 * **Add ad** for one ad set in the Optimize tab's Meta ad sets panel (#7960): the ad's text, an optional image or video
 * stored for the brief, whether to turn it on, and an ad it replaces. **Review** checks the form and shows what will
 * happen; **Add ad** there emits `submitted` once. The parent sends it and owns its outcome. The rules are
 * `campaign-meta-ad-add-form.utils.ts`'s. The brief's stored files are read only when an image or a video is wanted.
 */
@Component({
  selector: 'lfx-meta-ad-add-form',
  imports: [ButtonComponent, CheckboxComponent, InputTextComponent, SelectComponent, TextareaComponent],
  templateUrl: './meta-ad-add-form.component.html',
})
export class MetaAdAddFormComponent implements OnInit {
  private readonly campaignService = inject(CampaignService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  /** Focus moves to these as the confirm step opens and closes, since each step replaces the button that was pressed. */
  private readonly formRoot = viewChild<ElementRef<HTMLElement>>('formRoot');
  private readonly confirmText = viewChild<ElementRef<HTMLElement>>('confirmText');

  public readonly projectSlug = input.required<string>();
  public readonly briefId = input.required<string>();
  public readonly adSetId = input.required<string>();
  public readonly adSetName = input.required<string>();
  /** The ad set's ads, for choosing one to replace. */
  public readonly ads = input<readonly MetaAdDisplayRow[]>([]);
  /** Whether a video may be sent (`CampaignListResult.metaVideoEnabled`). */
  public readonly videoEnabled = input(false);
  /** An ad that was refused, to start from instead of an empty form. */
  public readonly refusedAd = input<MetaAdAddContent | null>(null);
  /** Whether nothing may be sent right now (another change on the campaign is in flight, or its row is held). */
  public readonly disabled = input(false);

  public readonly submitted = output<MetaAdAddContent>();
  public readonly cancelled = output<void>();

  protected readonly note = META_AD_ADD_NOTE;
  protected readonly pausedNote = META_AD_ADD_PAUSED_NOTE;

  protected readonly form = new FormGroup({
    primaryText: new FormControl(EMPTY_META_AD_ADD_DRAFT.primaryText, { nonNullable: true }),
    headline: new FormControl(EMPTY_META_AD_ADD_DRAFT.headline, { nonNullable: true }),
    description: new FormControl(EMPTY_META_AD_ADD_DRAFT.description, { nonNullable: true }),
    media: new FormControl<MetaAdAddMedia>(EMPTY_META_AD_ADD_DRAFT.media, { nonNullable: true }),
    imageAssetId: new FormControl(EMPTY_META_AD_ADD_DRAFT.imageAssetId, { nonNullable: true }),
    videoAssetId: new FormControl(EMPTY_META_AD_ADD_DRAFT.videoAssetId, { nonNullable: true }),
    activate: new FormControl(EMPTY_META_AD_ADD_DRAFT.activate, { nonNullable: true }),
    replacesAdId: new FormControl(EMPTY_META_AD_ADD_DRAFT.replacesAdId, { nonNullable: true }),
  });
  protected readonly draft = toSignal(
    this.form.valueChanges.pipe(
      startWith(null),
      map(() => this.form.getRawValue())
    ),
    { requireSync: true }
  );
  protected readonly files = signal<{ status: 'idle' | 'loading' | 'ready' | 'error'; images: MetaAdAddOption[]; videos: MetaAdAddOption[] }>({
    status: 'idle',
    images: [],
    videos: [],
  });
  /** Whether Review was pressed, so refusals show only once the operator tried. */
  private readonly attempted = signal(false);
  /** The reviewed ad waiting for the confirm step, or `null` while editing. */
  protected readonly reviewed = signal<MetaAdAddContent | null>(null);

  protected readonly mediaOptions = computed<{ label: string; value: MetaAdAddMedia }[]>(() => [
    { label: 'Text only', value: 'none' },
    { label: 'Stored image', value: 'image' },
    ...(this.videoEnabled() ? [{ label: 'Stored video', value: 'video' as const }] : []),
  ]);
  protected readonly replaceOptions = computed<MetaAdAddOption[]>(() => [{ label: 'No ad', value: '' }, ...metaAdAddReplaceOptions(this.ads())]);
  protected readonly errors = computed<MetaAdAddFieldErrors>(() => (this.attempted() ? metaAdAddDraftErrors(this.draft()) : {}));
  protected readonly fileError = computed(() => this.errors().imageAssetId ?? this.errors().videoAssetId ?? '');
  protected readonly errorSummary = computed(() => metaAdAddErrorSummary(this.errors()));
  protected readonly confirmation = computed(() => {
    const ad = this.reviewed();
    return ad === null ? '' : metaAdAddConfirmation(ad, this.adSetName(), this.ads());
  });

  public constructor() {
    this.form.controls.media.valueChanges.pipe(takeUntilDestroyed()).subscribe((media) => {
      const status = this.files().status;
      if (media !== 'none' && (status === 'idle' || status === 'error')) this.loadFiles();
    });
  }

  public ngOnInit(): void {
    const ad = this.refusedAd();
    if (ad !== null) this.form.setValue(metaAdAddDraftFromContent(ad));
  }

  /** Checks the form, then shows the confirm step. */
  protected review(): void {
    this.attempted.set(true);
    this.reviewed.set(metaAdAddContentFromDraft(this.draft(), this.adSetId(), this.ads()));
    if (this.reviewed() !== null) this.focusAfterRender(this.confirmText);
  }

  protected back(): void {
    this.reviewed.set(null);
    this.focusAfterRender(this.formRoot);
  }

  /** The confirm step's Add ad: hands the reviewed ad to the parent, once. */
  protected confirm(): void {
    const ad = this.reviewed();
    if (ad === null || this.disabled()) return;
    this.back();
    this.submitted.emit(ad);
  }

  protected loadFiles(): void {
    this.files.set({ status: 'loading', images: [], videos: [] });
    this.campaignService
      .listCreativeAssets(this.projectSlug(), this.briefId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (library) => this.files.set({ status: 'ready', ...metaAdAddFileOptions(library) }),
        error: () => this.files.set({ status: 'error', images: [], videos: [] }),
      });
  }

  private focusAfterRender(target: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(() => target()?.nativeElement.focus(), { injector: this.injector });
  }
}
