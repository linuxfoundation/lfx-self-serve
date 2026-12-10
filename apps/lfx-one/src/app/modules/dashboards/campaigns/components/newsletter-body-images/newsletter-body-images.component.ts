// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, ElementRef, inject, input, OnInit, output, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { NEWSLETTER_BODY_IMAGE_LIMIT } from '@lfx-one/shared/constants';
import type { AudienceContentImage, NewsletterBodyImageChoice, NewsletterBodyImageSlotInput } from '@lfx-one/shared/interfaces';

import { NewsletterBodyImageSlotComponent } from './newsletter-body-image-slot.component';

/**
 * A newsletter issue's image slots on Implement: one `NewsletterBodyImageSlotComponent` per slot,
 * and the slots' choices gathered in slot order for the staging payload.
 *
 * There is a slot for each of the previous issue's content images, which the staged draft keeps in
 * place (at the `[Image N]` line the page writes into the copy), and one more for each image link
 * the notes name beyond those, which campaign-service adds after the content. Capped at the
 * number campaign-service accepts. With no slot at all the control says how to get one.
 */
@Component({
  selector: 'lfx-newsletter-body-images',
  imports: [NewsletterBodyImageSlotComponent],
  templateUrl: './newsletter-body-images.component.html',
})
export class NewsletterBodyImagesComponent implements OnInit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  // === Inputs ===
  /** The previous issue's content images, in reading order, as the brand-newsletters read reports them. */
  public readonly previous = input<readonly AudienceContentImage[]>([]);
  /** The image links in the issue's notes, in order, each in download form: the Nth is offered to slot N. */
  public readonly noteLinks = input<readonly string[]>([]);
  public readonly projectSlug = input('');
  public readonly briefId = input('');
  public readonly available = input<boolean | null>(null);
  /**
   * The slots' choices from before this control was last destroyed, for the same brief: the page
   * hands them back when the Implement step mounts again. Taken once, on init, and passed to each
   * slot, so the page's own list emptying while the slots report again cannot reset them.
   */
  public readonly restore = input<readonly NewsletterBodyImageChoice[]>([]);

  // === Simple state ===
  private readonly choices = signal<ReadonlyMap<number, NewsletterBodyImageChoice>>(new Map());
  private readonly restored = signal<readonly NewsletterBodyImageChoice[]>([]);

  // === Derived state ===
  protected readonly slots: Signal<number[]> = computed(() => {
    const count = Math.min(Math.max(this.previous().length, this.noteLinks().length), NEWSLETTER_BODY_IMAGE_LIMIT);
    return Array.from({ length: count }, (_, index) => index + 1);
  });
  /** Each slot with the previous issue's image and the notes link it is offered, for the template. */
  protected readonly slotInputs: Signal<NewsletterBodyImageSlotInput[]> = computed(() =>
    this.slots().map((slot) => ({
      slot,
      previous: this.previous()[slot - 1] ?? null,
      noteLink: this.noteLinks()[slot - 1] ?? '',
      restore: this.restored().find((choice) => choice.slot === slot) ?? null,
    }))
  );
  /** Every mounted slot's latest choice, in slot order; a slot that is gone takes its choice with it. */
  public readonly choiceList: Signal<NewsletterBodyImageChoice[]> = computed(() => {
    const slots = new Set(this.slots());
    return [...this.choices().values()].filter((choice) => slots.has(choice.slot)).sort((a, b) => a.slot - b.slot);
  });
  /**
   * Sent whenever a slot reports a choice or the slots change. Emitted from the slot's own report
   * rather than derived through an observable, so the page has the new list in the same change
   * detection pass as the slot's report, one hop up, instead of one pass later.
   */
  public readonly choicesChange = output<NewsletterBodyImageChoice[]>();

  public constructor() {
    // A slot that is gone takes its choice with it: the list is sent again when the slots change.
    toObservable(this.slots)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.choicesChange.emit(this.choiceList()));
  }

  public ngOnInit(): void {
    this.restored.set(this.restore());
  }

  /**
   * Bring the control into view and put focus on the first slot's chosen mode: the page's preview
   * offers a `Change images` action, and this is where the change is made. A browser without
   * `scrollIntoView` (the test runtime) still gets the focus.
   */
  public focus(): void {
    const el = this.host.nativeElement;
    el.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    el.querySelector<HTMLInputElement>('input[type="radio"]:checked')?.focus({ preventScroll: true });
  }

  protected onSlotChoice(choice: NewsletterBodyImageChoice): void {
    this.choices.update((current) => new Map(current).set(choice.slot, choice));
    this.choicesChange.emit(this.choiceList());
  }
}
