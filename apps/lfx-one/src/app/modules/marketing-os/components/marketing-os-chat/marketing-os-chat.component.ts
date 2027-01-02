// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { isPlatformBrowser, NgTemplateOutlet } from '@angular/common';
import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  linkedSignal,
  PLATFORM_ID,
  signal,
  Signal,
  TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MARKETING_OS_CMO_BOT_ID, MARKETING_OS_DETAILS_DOCK_QUERY } from '@lfx-one/shared/constants';
import { MarketingOsAgentExpression, MarketingOsBotIdentity, MarketingOsTurn } from '@lfx-one/shared/interfaces';
import {
  marketingOsBotIdentity,
  marketingOsConversationTitle,
  marketingOsGreeting,
  marketingOsHasBrandBook,
  marketingOsNextPrompt,
  marketingOsToolLabel,
  marketingOsTurns,
} from '@lfx-one/shared/utils';
import { marketingOsCanAskAboutEvent } from '@lfx-one/shared/utils/marketing-os-event-access.utils';
import { AppService } from '@services/app.service';
import { MarketingOsChatService } from '@services/marketing-os-chat.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { UserService } from '@services/user.service';
import { firstValueFrom, fromEvent } from 'rxjs';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiDrawerComponent } from '../../../../shared/uikit/drawer/drawer.component';
import { UiDrawerService } from '../../../../shared/uikit/drawer/drawer.service';
import { UiEmptyStateComponent } from '../../../../shared/uikit/empty-state/empty-state.component';
import { UiMenuItemComponent } from '../../../../shared/uikit/menu/menu-item.component';
import { UiMenuComponent } from '../../../../shared/uikit/menu/menu.component';
import { UiModalComponent } from '../../../../shared/uikit/modal/modal.component';
import { UiModalService } from '../../../../shared/uikit/modal/modal.service';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';
import { UiSpinnerComponent } from '../../../../shared/uikit/spinner/spinner.component';
import { UiTooltipDirective } from '../../../../shared/uikit/tooltip/tooltip.directive';
import { MarketingOsBotMarkComponent } from '../marketing-os-bot-mark/marketing-os-bot-mark.component';
import { MarketingOsChatComposerComponent } from '../marketing-os-chat-composer/marketing-os-chat-composer.component';
import { MarketingOsEventPickerComponent } from '../marketing-os-chat-composer/marketing-os-event-picker.component';
import { MarketingOsChatDetailsComponent } from '../marketing-os-chat-details/marketing-os-chat-details.component';
import { MarketingOsChatHistoryComponent } from '../marketing-os-chat-history/marketing-os-chat-history.component';
import { MarketingOsChatLibraryComponent } from '../marketing-os-chat-library/marketing-os-chat-library.component';
import { MarketingOsSavedOutputsComponent } from '../marketing-os-chat-library/marketing-os-saved-outputs.component';
import { MarketingOsChatPropertiesComponent } from '../marketing-os-chat-properties/marketing-os-chat-properties.component';
import { MarketingOsChatReplyComponent } from '../marketing-os-chat-reply/marketing-os-chat-reply.component';

/** The CMO Agent page: a welcome with one message box, then the conversation as it arrives, with its history and details at hand. */
@Component({
  selector: 'lfx-marketing-os-chat',
  host: { '(window:beforeunload)': 'beforeUnload($event)' },
  imports: [
    NgTemplateOutlet,
    RouterLink,
    MarketingOsBotMarkComponent,
    MarketingOsChatComposerComponent,
    MarketingOsEventPickerComponent,
    MarketingOsChatDetailsComponent,
    MarketingOsChatHistoryComponent,
    MarketingOsChatLibraryComponent,
    MarketingOsSavedOutputsComponent,
    MarketingOsChatPropertiesComponent,
    MarketingOsChatReplyComponent,
    UiButtonComponent,
    UiDrawerComponent,
    UiEmptyStateComponent,
    UiMenuComponent,
    UiMenuItemComponent,
    UiModalComponent,
    UiNoteComponent,
    UiSpinnerComponent,
    UiTooltipDirective,
  ],
  templateUrl: './marketing-os-chat.component.html',
})
export class MarketingOsChatComponent {
  private readonly destroyRef = inject(DestroyRef);
  private readonly chat = inject(MarketingOsChatService);
  private readonly marketingOs = inject(MarketingOsService);
  private readonly userService = inject(UserService);
  private readonly drawers = inject(UiDrawerService);
  private readonly modal = inject(UiModalService);
  private readonly generation = this.marketingOs.generation();
  private readonly leaveDialog = viewChild.required<TemplateRef<unknown>>('leaveDialog');
  private confirmation: DialogRef<boolean> | null = null;
  private discardOnExit = false;
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly bots = this.chat.bots;
  protected readonly status = this.chat.status;
  protected readonly transcript = this.chat.transcript;
  protected readonly failure = this.chat.failure;
  protected readonly stopping = this.chat.stopping;
  protected readonly pendingApprovals = this.chat.pendingApprovals;
  protected readonly preparingBuild = this.chat.brandBuild;
  protected readonly draftSaved = this.chat.draftSaved;

  protected readonly draft = signal('');
  protected readonly detailsDocked = signal(false);
  /** The person scrolled up to read, so new text no longer moves the page under them. */
  protected readonly away = signal(false);

  protected readonly identities: Signal<MarketingOsBotIdentity[]> = computed(() => (this.bots() ?? []).map(marketingOsBotIdentity));
  protected readonly bot: Signal<MarketingOsBotIdentity | null> = computed(() => this.identities().find((item) => item.id === this.chat.botId()) ?? null);
  protected readonly brandBook: Signal<boolean> = computed(() => marketingOsHasBrandBook(this.marketingOs.session()));
  protected readonly savedThread = computed(() => (this.marketingOs.session()?.features?.['documents'] ? this.chat.threadId() : null));
  protected readonly keepChat = computed(() => !!this.draft() || !!this.preparingBuild() || this.status() !== 'idle');
  protected readonly turns: Signal<MarketingOsTurn[]> = computed(() => marketingOsTurns(this.transcript().entries));
  protected readonly welcome: Signal<boolean> = computed(() => !this.turns().length && this.status() === 'idle');
  protected readonly title: Signal<string> = this.initTitle();
  protected readonly greeting: Signal<string> = this.initGreeting();
  protected readonly activity: Signal<string> = this.initActivity();
  protected readonly chatOutside = this.chat.outside;
  protected readonly returnedEventId = this.chat.returnedEventId;
  protected readonly filesOutside = this.chat.filesOutside;
  // A saved conversation opens at rest. Only a live reply that just finished gets a completion animation.
  protected readonly expression = linkedSignal({
    source: () => ({ id: this.turns().at(-1)?.id, status: this.status(), pending: this.pendingApprovals().length > 0, transcript: this.transcript() }),
    computation: ({ id, status, pending, transcript }, previous): MarketingOsAgentExpression => {
      if (status === 'running' || status === 'sending') return 'working';
      if (status !== 'idle' || transcript.error || transcript.notice) return 'idle';
      if (pending) return 'waiting';
      if (previous?.source.id === id && previous?.value === 'working' && transcript.settled && this.turns().at(-1)?.items.length) return 'done';
      return 'idle';
    },
  });
  protected readonly canAddEvent = computed(
    () =>
      this.status() === 'idle' &&
      this.chatOutside() !== null &&
      !this.preparingBuild() &&
      marketingOsCanAskAboutEvent(this.marketingOs.session(), this.chat.botId())
  );
  protected readonly readyToSend = computed(
    () => this.status() === 'idle' && (!this.returnedEventId() || (this.canAddEvent() && !!this.eventPicker()?.selected()))
  );
  protected readonly disclosure: Signal<string> = computed(() => {
    const build = this.chat.brandBuild();
    if (build) {
      const provider = build.provider === 'openrouter' ? 'OpenRouter' : build.provider;
      return 'When you send, website text and any notes go to ' + build.model + ' at ' + provider + ' and its model provider.';
    }
    if (this.canAddEvent() && this.eventPicker()?.selected()) {
      const who = this.chatOutside() ? 'OpenRouter and its model provider' : 'The CMO Agent';
      return who + ' will receive the event title, dates, registrations, budget and open tasks, plus the names and invitation dates of overlapping events.';
    }
    return '';
  });
  /** Only the CMO Agent suggests a prompt. Its prompts are about work the other Bots don't do. */
  protected readonly suggestion: Signal<string> = computed(() => (this.chat.botId() === MARKETING_OS_CMO_BOT_ID ? marketingOsNextPrompt(this.turns()) : ''));
  protected readonly turnKey: Signal<string> = computed(() => `${this.chatCount()}:${this.turns().length}`);
  protected readonly detailsTurn: Signal<MarketingOsTurn | null> = computed(() => this.turns().find((turn) => turn.id === this.detailsId()) ?? null);

  /** The reply the Details were opened from. */
  protected readonly detailsId = signal<string | null>(null);
  private readonly chatCount = signal(0);

  private readonly composer = viewChild(MarketingOsChatComposerComponent);
  private readonly eventPicker = viewChild(MarketingOsEventPickerComponent);
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  private readonly historyDrawer = viewChild.required<TemplateRef<unknown>>('historyDrawer');
  private readonly detailsDrawer = viewChild.required<TemplateRef<unknown>>('detailsDrawer');
  private readonly libraryDrawer = viewChild.required<TemplateRef<unknown>>('libraryDrawer');
  private readonly dockQuery = this.isBrowser ? window.matchMedia?.(MARKETING_OS_DETAILS_DOCK_QUERY) : undefined;
  private drawer: DialogRef | null = null;
  /** A reader who chose the end of this reply should keep seeing new text as it streams in. */
  private followEndFor?: string;

  public constructor() {
    void this.chat.loadBots();
    this.takeBackUnsent();
    afterRenderEffect(() => {
      if (this.chat.brandBuild() && this.welcome()) this.composer()?.focus();
    });
    this.followText();
    // The conversation fills the window, so the app's footer would only push it off the screen.
    const releaseFooter = inject(AppService).claimFooter();
    if (this.dockQuery) {
      fromEvent(this.dockQuery, 'change')
        .pipe(takeUntilDestroyed())
        .subscribe(() => this.closeDetails());
    }
    this.marketingOs.ended$.pipe(takeUntilDestroyed()).subscribe(() => this.removeOverlays());
    this.destroyRef.onDestroy(() => {
      // Leave an edited setup in this session's Brand Manager chat when navigating back to the book.
      if (this.current() && this.status() === 'idle' && this.chat.returnedText() === null) {
        if (this.discardOnExit) {
          this.chat.returnedEventId.set(null);
          if (this.chat.brandBuild()) this.chat.newChat();
        } else if (this.chat.brandBuild()) {
          this.chat.returnedText.set(this.draft());
        }
      }
      releaseFooter();
      this.removeOverlays();
    });
  }

  public canLeave(backToBook = false): boolean | Promise<boolean> {
    if (!this.current()) return true;
    this.discardOnExit = false;
    if (backToBook && this.chat.brandBuild() && this.status() === 'idle') return true;
    if (!this.hasDraft()) return true;
    return this.askToDiscard().then((discard) => {
      this.discardOnExit = discard;
      return discard;
    });
  }

  protected beforeUnload(event: Event): void {
    if (this.current() && this.hasDraft()) event.preventDefault();
  }

  protected closeConfirmation(discard: boolean): void {
    this.confirmation?.close(discard);
  }

  protected retryBots(): void {
    void this.chat.loadBots();
  }

  protected async selectBot(id: string): Promise<void> {
    if (id === this.chat.botId()) return;
    if (this.hasDraft() && !(await this.askToDiscard())) return;
    this.startOver();
    this.chat.selectBot(id);
  }

  protected async newChat(): Promise<void> {
    if (this.hasDraft() && !(await this.askToDiscard())) return;
    this.drawer?.close();
    this.startOver();
    this.chat.newChat();
    this.composer()?.focus();
  }

  protected async openThread(threadId: string): Promise<void> {
    if (threadId !== this.chat.threadId() && this.hasDraft() && !(await this.askToDiscard())) return;
    this.drawer?.close();
    if (threadId === this.chat.threadId()) return;
    this.startOver();
    void this.chat.openThread(threadId);
  }

  protected openHistory(): void {
    this.openDrawer(this.historyDrawer(), 440);
  }

  protected closeDrawer(): void {
    this.drawer?.close();
  }

  protected openLibrary(): void {
    this.openDrawer(this.libraryDrawer(), 440);
  }

  protected reuseReply(text: string): void {
    if (this.draft() || this.status() !== 'idle' || this.preparingBuild()) return;
    this.insert(text);
    const drawer = this.drawer;
    drawer?.closed.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (!this.drawer && this.draft() === text) this.composer()?.focus();
    });
    drawer?.close();
  }

  protected showDetails(turnId: string): void {
    this.detailsId.set(turnId);
    if (this.dockQuery?.matches ?? true) this.detailsDocked.set(true);
    else this.openDrawer(this.detailsDrawer(), 420);
  }

  protected closeDetails(): void {
    this.detailsDocked.set(false);
    this.detailsId.set(null);
  }

  /** Puts a prompt in the message box for editing. Words already there stay as they are. */
  protected insert(text: string): void {
    this.composer()?.insert(text);
  }

  protected send(): void {
    const text = this.draft();
    if (!this.readyToSend() || !text.trim()) return;
    this.composer()?.clearAfterSend();
    this.away.set(false);
    const event = this.eventPicker()?.selected();
    this.eventPicker()?.clear();
    if (event) void this.chat.send(text, event.id);
    else void this.chat.send(text);
  }

  protected stop(): void {
    void this.chat.stop();
  }

  protected reconnect(): void {
    void this.chat.reconnect();
  }

  protected onScroll(): void {
    const element = this.scroller()?.nativeElement;
    if (!element) return;
    const remaining = element.scrollHeight - element.scrollTop - element.clientHeight;
    // Keep the position stable through the last few scroll events before reaching a tall reply's end.
    const tallFigure = remaining <= 48 && this.tallFigureReply(element);
    if (tallFigure && remaining <= 1) this.followEndFor = this.turns().at(-1)?.id;
    this.away.set(remaining > (tallFigure ? 1 : 48));
  }

  protected scrollToEnd(): void {
    this.followEndFor = this.turns().at(-1)?.id;
    this.away.set(false);
    const element = this.scroller()?.nativeElement;
    if (element) element.scrollTop = element.scrollHeight;
  }

  private current(): boolean {
    return this.isBrowser && this.marketingOs.status() === 'ready' && this.generation === this.marketingOs.generation();
  }

  private hasDraft(): boolean {
    return !!this.draft().trim() || !!this.chat.returnedText()?.trim();
  }

  private async askToDiscard(): Promise<boolean> {
    if (this.confirmation || !this.current()) return false;
    const draft = this.draft();
    const returned = this.chat.returnedText();
    this.confirmation = this.modal.open<boolean>(this.leaveDialog());
    const discard = await firstValueFrom(this.confirmation.closed, { defaultValue: false });
    this.confirmation = null;
    // A failed send can return a different question while the dialog is open.
    return discard === true && this.current() && draft === this.draft() && returned === this.chat.returnedText();
  }

  /** Nothing opened for one conversation stays for the next. */
  private startOver(): void {
    this.followEndFor = undefined;
    this.eventPicker()?.clear();
    this.draft.set('');
    this.closeDetails();
    this.away.set(false);
    this.chatCount.update((count) => count + 1);
  }

  private openDrawer(template: TemplateRef<unknown>, width: number): void {
    this.drawer?.close();
    const drawer = this.drawers.open(template, { width });
    this.drawer = drawer;
    drawer.closed.subscribe(() => {
      if (this.drawer === drawer) this.drawer = null;
    });
  }

  /**
   * A drawer is drawn outside this component, and closing it slides it out first. What it holds may not stay on the page
   * that long once the access ended, so it is taken off at once.
   */
  private removeOverlays(): void {
    this.confirmation?.close(false);
    this.drawer?.overlayRef.dispose();
    this.drawer = null;
  }

  private takeBackUnsent(): void {
    toObservable(this.chat.returnedText)
      .pipe(takeUntilDestroyed())
      .subscribe((text) => {
        if (text === null) return;
        // Words typed since then are kept after it.
        this.draft.update((typed) => (typed.trim() ? `${text}\n\n${typed}` : text));
        this.chat.returnedText.set(null);
      });
  }

  private tallFigureReply(element: HTMLElement): Element | null {
    const reply = element.querySelector('lfx-marketing-os-chat-reply[data-latest-reply]');
    return reply && reply.clientHeight > element.clientHeight && reply.querySelector('lfx-marketing-os-chat-figure') ? reply : null;
  }

  private followText(): void {
    afterRenderEffect(() => {
      this.transcript();
      this.activity();
      const element = this.scroller()?.nativeElement;
      if (!element || untracked(this.away)) return;
      // Long figures can fill the entire phone viewport. Start with the reply and keep its controls in the scroll flow.
      const reply = this.tallFigureReply(element);
      if (reply && this.followEndFor !== this.turns().at(-1)?.id) {
        element.scrollTop += reply.getBoundingClientRect().top - element.getBoundingClientRect().top;
        return;
      }
      element.scrollTop = element.scrollHeight;
    });
  }

  private initTitle(): Signal<string> {
    return computed(() => {
      const saved = this.chat.conversations().find((item) => item.threadId === this.chat.threadId());
      return (saved?.summary && marketingOsConversationTitle(saved)) || this.turns()[0]?.question?.trim() || 'New chat';
    });
  }

  private initGreeting(): Signal<string> {
    // The server has another clock than the person.
    const hour = this.isBrowser ? new Date().getHours() : null;
    return computed(() => {
      const user = this.userService.user();
      return marketingOsGreeting(hour, user?.given_name || user?.name || '');
    });
  }

  private initActivity(): Signal<string> {
    return computed(() => {
      switch (this.status()) {
        case 'sending':
          return this.chat.buildProgress() || 'Sending…';
        case 'reconnecting':
          return 'Connecting to the conversation…';
        case 'running': {
          const step = this.turns()
            .at(-1)
            ?.steps.find((call) => call.status === 'running');
          return step ? `${marketingOsToolLabel(step.name)}…` : 'Writing…';
        }
        default:
          return '';
      }
    });
  }
}
