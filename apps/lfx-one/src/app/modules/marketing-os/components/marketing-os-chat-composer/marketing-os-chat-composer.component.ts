// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterRenderEffect, booleanAttribute, Component, computed, ElementRef, input, linkedSignal, model, output, Signal, viewChild } from '@angular/core';
import { MARKETING_OS_MAX_MESSAGE_LENGTH } from '@lfx-one/shared/constants';
import { MarketingOsBotCharacter } from '@lfx-one/shared/interfaces';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiKeyboardInputComponent } from '../../../../shared/uikit/keyboard-input/keyboard-input.component';

/**
 * The message box, with one suggested prompt. A suggestion is only ever put into an empty box, for the person to edit:
 * it never replaces their words and never sends itself.
 */
@Component({
  selector: 'lfx-marketing-os-chat-composer',
  imports: [UiButtonComponent, UiKeyboardInputComponent],
  templateUrl: './marketing-os-chat-composer.component.html',
  host: { class: 'block' },
})
export class MarketingOsChatComposerComponent {
  public readonly draft = model.required<string>();
  /** Keep the recipient in the accessible label even when the prompt is conversational. */
  public readonly botName = input.required<string>();
  public readonly character = input<MarketingOsBotCharacter>('other');
  /** The chat takes a message now. */
  public readonly ready = input.required<boolean>();
  /** A reply is being written, so Send becomes Stop. */
  public readonly running = input<boolean>(false);
  public readonly stopping = input<boolean>(false);
  public readonly suggestion = input<string>('');
  /** Changes with every turn. A dismissed suggestion stays away until then. */
  public readonly turnKey = input<string>('');
  /** A new chat shows its suggestion as a button; later ones show in the box itself. */
  public readonly starter = input<boolean, unknown>(false, { transform: booleanAttribute });
  /** Who else reads the message, once the service has said so. */
  public readonly outside = input(false);
  public readonly filesOutside = input(false);
  public readonly disclosure = input<string>('');

  public readonly sent = output<void>();
  public readonly stopped = output<void>();

  protected readonly maxLength = MARKETING_OS_MAX_MESSAGE_LENGTH;
  /** Put away with Escape. */
  protected readonly dismissed = linkedSignal<string, boolean>({ source: this.turnKey, computation: () => false });
  /** Already put in the box, so Tab moves on again even once the box is emptied. */
  private readonly used = linkedSignal<string, boolean>({ source: this.turnKey, computation: () => false });
  protected readonly canSend: Signal<boolean> = computed(() => this.ready() && !!this.draft().trim());
  /** Tab puts the suggestion in the box. Otherwise Tab moves on, as everywhere. */
  protected readonly offers: Signal<boolean> = computed(() => !!this.suggestion() && this.ready() && !this.dismissed() && !this.used() && !this.draft());
  protected readonly placeholder: Signal<string> = computed(() => {
    if (this.starter()) return this.character() === 'cmo' ? 'What would you like to work on?' : `Message ${this.botName()}`;
    return this.offers() ? this.suggestion() : `Ask ${this.botName()} anything`;
  });

  private readonly box = viewChild.required<ElementRef<HTMLTextAreaElement>>('box');

  public constructor() {
    afterRenderEffect(() => {
      this.draft();
      const box = this.box().nativeElement;
      box.style.height = 'auto';
      box.style.height = `${box.scrollHeight}px`;
    });
  }

  public focus(): void {
    this.box().nativeElement.focus();
  }

  public clearAfterSend(): void {
    this.draft.set('');
    // A paste and Enter can land before Angular renders the nonempty value.
    this.box().nativeElement.value = '';
  }

  /** Puts a prompt in an empty box and moves there. With words already in it, only moves there. */
  public insert(text: string): void {
    const box = this.box().nativeElement;
    // The element's own value: words still being composed are not in the draft yet.
    if (!this.draft() && !box.value) {
      this.draft.set(text);
      box.value = text;
      box.setSelectionRange(text.length, text.length);
    }
    box.focus();
  }

  protected useSuggestion(): void {
    this.used.set(true);
    this.insert(this.suggestion());
  }

  protected submit(): void {
    if (this.canSend()) this.sent.emit();
  }

  protected onKeydown(event: KeyboardEvent): void {
    // Such an Enter or Tab picks a word in an input method. Safari only says so with the old key code.
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.submit();
      return;
    }
    const plain = !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey && !event.repeat;
    if (!plain || !this.offers() || this.box().nativeElement.value) return;
    if (event.key === 'Tab') {
      event.preventDefault();
      this.useSuggestion();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.dismissed.set(true);
    }
  }
}
