// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterNextRender, Component, computed, ElementRef, inject, Injector, input, model, output } from '@angular/core';
import { ButtonComponent } from '@components/button/button.component';
import { CREATIVE_ASSET_MIME_TYPES, REDDIT_CAROUSEL_HEADLINE_MAX, REDDIT_CAROUSEL_MAX_CARDS, REDDIT_CAROUSEL_MIN_CARDS } from '@lfx-one/shared/constants';
import type { CreativeAssetLibraryState, RedditCarouselCardDraft, RedditCarouselCardView } from '@lfx-one/shared/interfaces';
import { linkedInCarouselImagesNote, moveLinkedInCarouselCard, newRedditCarouselCardDraft, redditCarouselCardViews } from '@lfx-one/shared/utils';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';

/**
 * The Reddit carousel editor on the Implement tab (#7481): 2 to 6 cards, each a stored image from the brief's library, a
 * headline and the page it links to, added, removed and reordered here. Turning the carousel off empties the cards. The
 * parent owns the cards, the library read and the upload, sends them as `redditConfig.carouselCards`, and holds Create;
 * the rules live in `campaign-reddit-carousel.utils.ts`.
 */
@Component({
  selector: 'lfx-reddit-carousel-editor',
  imports: [ButtonComponent, UiInputComponent, UiOptionComponent, UiSelectComponent],
  templateUrl: './reddit-carousel-editor.component.html',
})
export class RedditCarouselEditorComponent {
  /** The cards; empty while no carousel is chosen. */
  public readonly cards = model.required<RedditCarouselCardDraft[]>();
  /** The brief's stored images each card picks from, as the parent read them. */
  public readonly library = input<CreativeAssetLibraryState>({ status: 'idle', assets: [] });
  /** The brief the cards' stored images are for; a pick records it. */
  public readonly briefId = input('');
  /** Where a new card links: the registration page. */
  public readonly destinationUrl = input('');
  /** File names this session uploaded into the brief's library, by stored asset id (`creativeUploadNamesByAsset`). */
  public readonly uploadNames = input<Readonly<Record<string, string>>>({});
  /** Why a carousel cannot be sent with the current objective, or `''`: no start is offered, and kept cards say why. */
  public readonly blockedReason = input('');
  /** Files chosen to upload into the brief's library; the parent queues them, and they are offered once stored. */
  public readonly upload = output<File[]>();
  /** Asks the parent to start a carousel (it seeds the cards from the variants). */
  public readonly start = output<void>();
  /** The carousel was stopped where no start is offered (Video Views): the parent moves focus to the objective. */
  public readonly stopped = output<void>();

  private readonly injector = inject(Injector);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  protected readonly maxCards = REDDIT_CAROUSEL_MAX_CARDS;
  protected readonly minCards = REDDIT_CAROUSEL_MIN_CARDS;
  protected readonly headlineMax = REDDIT_CAROUSEL_HEADLINE_MAX;
  protected readonly imageAccept = CREATIVE_ASSET_MIME_TYPES.join(',');
  protected readonly views = computed<RedditCarouselCardView[]>(() =>
    redditCarouselCardViews(this.cards(), this.library(), this.briefId(), this.uploadNames())
  );
  /** Before the brief is saved the parent could not queue a chosen file, so no upload is offered. */
  protected readonly canUpload = computed(() => this.briefId() !== '');
  protected readonly imagesNote = computed(() => linkedInCarouselImagesNote(this.library()));

  protected onTextChange(key: string, field: 'headline' | 'destinationUrl', value: string): void {
    this.cards.update((cards) => cards.map((card) => (card.key === key ? { ...card, [field]: value } : card)));
  }

  /** A picked stored image, recorded with the brief it was picked for; `''` (the "No image" option) clears it. */
  protected onImagePick(key: string, value: string | null): void {
    const id = value ?? '';
    const briefId = id === '' ? '' : this.briefId();
    this.cards.update((cards) => cards.map((card) => (card.key === key ? { ...card, imageAssetId: id, imageAssetBriefId: briefId } : card)));
  }

  protected add(): void {
    this.cards.update((cards) => (cards.length >= REDDIT_CAROUSEL_MAX_CARDS ? cards : [...cards, newRedditCarouselCardDraft(cards, this.destinationUrl())]));
  }

  protected remove(key: string): void {
    this.cards.update((cards) => (cards.length <= REDDIT_CAROUSEL_MIN_CARDS ? cards : cards.filter((card) => card.key !== key)));
  }

  protected move(key: string, step: -1 | 1): void {
    this.cards.update((cards) => moveLinkedInCarouselCard(cards, key, step));
  }

  /** Stop using a carousel: the cards go, the create is an image or post ad again, and focus moves to what replaces the editor. */
  protected stop(): void {
    this.cards.set([]);
    // The focused button goes with the cards: keyboard users land on "Use a carousel instead", or the parent's objective.
    afterNextRender(
      () => {
        const start = this.host.nativeElement.querySelector<HTMLElement>('[data-testid="reddit-carousel-editor-start"] button');
        if (start) start.focus();
        else this.stopped.emit();
      },
      { injector: this.injector }
    );
  }

  /** Hand the chosen files to the parent and clear the chooser, so choosing the same file again is a new selection. */
  protected onFiles(event: Event): void {
    const chooser = event.target as HTMLInputElement;
    const files = Array.from(chooser.files ?? []);
    chooser.value = '';
    if (files.length > 0) this.upload.emit(files);
  }
}
