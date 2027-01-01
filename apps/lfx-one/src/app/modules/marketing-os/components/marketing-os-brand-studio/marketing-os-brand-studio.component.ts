// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Dialog, DialogRef } from '@angular/cdk/dialog';
import { DatePipe, DOCUMENT, isPlatformBrowser, NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  inject,
  Injector,
  input,
  linkedSignal,
  model,
  output,
  PLATFORM_ID,
  signal,
  Signal,
  TemplateRef,
  viewChild,
} from '@angular/core';
import { MARKETING_OS_BRAND_MAX_RULES, MARKETING_OS_BRAND_TABS } from '@lfx-one/shared/constants';
import {
  MarketingOsBrandBookDraft,
  MarketingOsBrandBookState,
  MarketingOsBrandBookEntry,
  MarketingOsBrandFramework,
  MarketingOsBrandKit,
  MarketingOsBrandSwatch,
  UiTabItem,
} from '@lfx-one/shared/interfaces';
import { marketingOsBookSections, marketingOsSafeUrl, marketingOsSwatch } from '@lfx-one/shared/utils';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiDrawerComponent } from '../../../../shared/uikit/drawer/drawer.component';
import { UiDrawerService } from '../../../../shared/uikit/drawer/drawer.service';
import { UiInputComponent } from '../../../../shared/uikit/input/input.component';
import { UiMenuComponent } from '../../../../shared/uikit/menu/menu.component';
import { UiMenuItemComponent } from '../../../../shared/uikit/menu/menu-item.component';
import { UiEmptyStateComponent } from '../../../../shared/uikit/empty-state/empty-state.component';
import { UiTabsComponent } from '../../../../shared/uikit/tabs/tabs.component';
import { MarketingOsBrandPanelComponent } from '../marketing-os-brand-panel/marketing-os-brand-panel.component';

import { approvedMaterials } from './materials';
import { MarketingOsBrandMaterialsComponent } from './marketing-os-brand-materials.component';
import { animatePageTurn } from './page-turn';

/** A Brand Book in six tabs. Everything the book holds is on one of them, and all its text is drawn as text, never as HTML. */
@Component({
  selector: 'lfx-marketing-os-brand-studio',
  imports: [
    DatePipe,
    UiDrawerComponent,
    UiMenuComponent,
    UiMenuItemComponent,
    UiInputComponent,
    MarketingOsBrandMaterialsComponent,
    NgTemplateOutlet,
    MarketingOsBrandPanelComponent,
    UiButtonComponent,
    UiEmptyStateComponent,
    UiTabsComponent,
  ],
  templateUrl: './marketing-os-brand-studio.component.html',
  styleUrl: './marketing-os-brand-studio.component.scss',
  host: { class: 'flex min-w-0 flex-col gap-[16px]' },
})
export class MarketingOsBrandStudioComponent {
  public readonly draft = input.required<MarketingOsBrandBookDraft>();
  /** Images already read through the service, by the logo's address. A logo that is not here is shown as a link only. */
  public readonly logos = input<Record<string, string>>({});
  public readonly canEdit = input<boolean>(false);

  public readonly approved = input(false);
  public readonly foundationName = input('Brand Book');
  public readonly versionNumber = input<number | null>();
  public readonly approvedAt = input<string | null>();
  public readonly botContext = input<MarketingOsBrandBookState['botKit']>();
  public readonly readerPreview = model(false);
  public readonly canChangeRules = input(false);
  public readonly privateRules = input<MarketingOsBrandKit | null>();
  public readonly historyRequested = output<void>();
  public readonly accessRequested = output<void>();
  public readonly editRequested = output<string>();
  public readonly rulesChanged = output<{ rules: string[]; lookupRules: string[]; vocabulary?: MarketingOsBrandKit['vocabulary'] }>();
  public readonly tab = model('overview');

  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly drawers = inject(UiDrawerService);
  private readonly dialogs = inject(Dialog);
  private readonly details = viewChild.required<TemplateRef<unknown>>('details');
  private readonly magazine = viewChild.required<TemplateRef<unknown>>('magazine');
  private readonly injector = inject(Injector);
  private animations: Animation[] = [];
  private overlay: DialogRef | null = null;

  protected readonly today = signal(new Date().toISOString().slice(0, 10));
  protected readonly editable = computed(() => this.canEdit() && !this.readerPreview());
  protected readonly mode = linkedSignal({
    source: () => this.readerPreview(),
    computation: (preview, previous): string => (previous?.source && !preview ? 'Manage' : 'Read'),
  });
  protected readonly modes = computed(() => [...(this.approved() ? ['Use'] : []), 'Read', ...(this.editable() ? ['Manage'] : [])]);
  protected readonly section = signal('');
  protected readonly sectionName = signal('');
  protected readonly spread = signal(0);
  protected readonly departing = signal<number | null>(null);
  protected readonly renderedSpreads = computed(() => {
    const old = this.departing();
    return old === null ? [this.spread()] : [old, this.spread()];
  });
  protected readonly rule = linkedSignal({
    source: () => this.privateRules()?.rules,
    computation: (rules, previous): string => (rules?.[0] === previous?.value?.trim() ? '' : (previous?.value ?? '')),
  });
  protected readonly avoid = linkedSignal({
    source: () => this.privateRules()?.vocabulary,
    computation: (terms, previous): string => (terms?.at(-1)?.avoid === previous?.value?.trim() ? '' : (previous?.value ?? '')),
  });
  protected readonly useInstead = linkedSignal({
    source: () => this.privateRules()?.vocabulary,
    computation: (terms, previous): string => (terms?.at(-1)?.use === previous?.value?.trim() ? '' : (previous?.value ?? '')),
  });
  /** Offer Undo only for the first saved snapshot matching our removal. A later snapshot always retires it. */
  protected readonly undo = linkedSignal<MarketingOsBrandKit | null | undefined, { before: MarketingOsBrandKit; expected: string; saved: boolean } | null>({
    source: () => this.privateRules(),
    computation: (kit, previous) => {
      const pending = previous?.value;
      if (!kit || !pending || pending.saved || JSON.stringify([kit.rules ?? [], kit.lookupRules ?? []]) !== pending.expected) return null;
      return { ...pending, saved: true };
    },
  });
  protected readonly maxRules = MARKETING_OS_BRAND_MAX_RULES;
  protected readonly copyResult = signal('');
  protected readonly shortcuts = [
    ['identity', 'Identity'],
    ['messaging', 'Messaging framework'],
    ['voice', 'Voice and writing'],
    ['rules', 'Rules and vocabulary'],
    ['visual', 'Look'],
    ['products', 'Products and proof'],
    ['audiences', 'Audiences and links'],
  ];
  protected readonly chapters = [
    { title: '01 · Messaging Framework', section: 'messaging', spread: 1 },
    { title: '02 · Identity & Story', section: 'identity', spread: 2 },
    { title: '03 · Visual Identity', section: 'visual', spread: 2 },
    { title: '04 · Voice & Writing', section: 'voice', spread: 3 },
    { title: '05 · Rules & Guardrails', section: 'rules', spread: 3 },
    { title: '06 · Products', section: 'products', spread: 4 },
    { title: '07 · Audiences & Links', section: 'audiences', spread: 4 },
  ];
  protected readonly spreads = [
    [
      { title: '', section: 'cover' },
      { title: 'Contents', section: 'contents' },
    ],
    [this.chapters[0], { title: 'Pillar Messaging Matrix', section: 'pillars' }],
    this.chapters.slice(1, 3),
    this.chapters.slice(3, 5),
    this.chapters.slice(5),
  ];

  protected readonly kit: Signal<MarketingOsBrandKit> = computed(() => this.draft().kit ?? {});
  protected readonly framework: Signal<MarketingOsBrandFramework> = computed(() => this.draft().framework ?? { pillars: [] });
  /** Who each line of the framework is written for. */
  protected readonly ladder: Signal<{ label: string; reader: string; text: string }[]> = computed(() => {
    const { vision, mission, positioning, tagline } = this.framework();
    return [
      { label: 'Vision', reader: 'Internal · Long', text: vision ?? '' },
      { label: 'Mission', reader: 'Internal · Long', text: mission ?? '' },
      { label: 'Positioning statement', reader: 'Industry · Medium', text: positioning ?? '' },
      { label: 'Tagline', reader: 'Audience · Short', text: tagline ?? '' },
    ].filter(({ text }) => text);
  });
  /** Older books keep proof and quotes as lists, newer ones as one text. */
  protected readonly pillars: Signal<{ title: string; value?: string; message: string; proofs: string[]; bites: string[] }[]> = computed(() =>
    this.framework().pillars.map(({ title, value, message, proof, proofPoints, soundBites, quotes }) => ({
      title,
      value,
      message,
      proofs: [proof ?? '', ...(proofPoints ?? [])].filter(Boolean),
      bites: [soundBites ?? '', ...(quotes ?? [])].filter(Boolean),
    }))
  );
  protected readonly swatches: Signal<{ name: string; value: string; swatch: MarketingOsBrandSwatch | null }[]> = computed(() =>
    (this.kit().colors ?? []).map(({ name, value }) => ({ name, value, swatch: marketingOsSwatch(name, value) }))
  );
  protected readonly logoCards: Signal<{ label: string; url: string; image: string | null; href: string | null; downloadable: boolean }[]> = computed(() => {
    const allowed = new Set(approvedMaterials(this.draft(), this.today()).logos.map((l) => l.url));
    return (this.kit().logos ?? []).map(({ label, url }) => ({
      label,
      url,
      image: this.logos()[url] ?? null,
      href: marketingOsSafeUrl(url),
      downloadable: allowed.has(url),
    }));
  });
  protected readonly website: Signal<string | null> = computed(() => marketingOsSafeUrl(this.kit().website));
  /** Lists of named fields, with their labels, choices and addresses already in words. */
  protected readonly records: Signal<Record<string, MarketingOsBrandBookEntry[][]>> = computed(() =>
    Object.fromEntries(marketingOsBookSections(this.draft()).flatMap((section) => (section.kind === 'records' ? [[section.key, section.records]] : [])))
  );
  protected readonly ruleCount: Signal<number> = computed(() => {
    const { rules, lookupRules } = this.kit();
    return [rules, lookupRules].reduce((sum, list) => sum + (list?.length ?? 0), 0);
  });
  protected readonly tabs: Signal<UiTabItem[]> = computed(() =>
    MARKETING_OS_BRAND_TABS.map((tab) => (tab.value === 'rules' && this.ruleCount() ? { ...tab, count: this.ruleCount() } : { ...tab }))
  );
  /** The version has nothing for the open tab. */
  protected readonly emptyTab: Signal<boolean> = this.initEmptyTab();

  protected readonly workingRules = computed(() => (this.editable() && this.privateRules()) || this.kit());
  protected readonly allRules = computed(() => [...(this.workingRules().rules ?? []), ...(this.workingRules().lookupRules ?? [])]);
  protected readonly onPrompt = computed(() => this.workingRules().rules?.length ?? 0);
  protected readonly copyOptions = computed(() =>
    [
      { label: 'Tagline', text: this.framework().tagline },
      { label: 'One-liner', text: this.draft().summary.text },
      { label: 'Full boilerplate', text: this.kit().boilerplate },
    ].filter((item) => item.text)
  );

  protected readonly labels: Record<string, string> = {
    identity: 'Identity',
    messaging: 'Messaging Framework',
    visual: 'Visual Identity',
    voice: 'Voice & Writing',
    rules: 'Rules & Guardrails',
    products: 'Products',
    audiences: 'Audiences',
  };
  protected readonly templates = computed(() => this.kit().links?.filter((l) => /\btemplates?\b/i.test(l.label) && marketingOsSafeUrl(l.url)) ?? []);

  public constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => {
      this.finishTurn();
      this.overlay?.overlayRef.dispose();
    });
    if (!this.isBrowser) return;

    // Timers can be suspended while the tab is hidden or in the back/forward cache.
    let rollover: ReturnType<typeof setTimeout>;
    const refresh = () => {
      const now = new Date();
      this.today.set(now.toISOString().slice(0, 10));
      const next = new Date(now);
      next.setUTCHours(24, 0, 0, 0);
      clearTimeout(rollover);
      rollover = setTimeout(refresh, next.getTime() - now.getTime());
    };
    refresh();
    const view = this.document.defaultView;
    this.document.addEventListener('visibilitychange', refresh);
    view?.addEventListener('pageshow', refresh);
    view?.addEventListener('focus', refresh);
    destroyRef.onDestroy(() => {
      clearTimeout(rollover);
      this.document.removeEventListener('visibilitychange', refresh);
      view?.removeEventListener('pageshow', refresh);
      view?.removeEventListener('focus', refresh);
    });
  }

  public showMagazine(): void {
    if (!this.approved() || !this.isBrowser) return;
    this.overlay?.close();
    this.finishTurn();
    this.spread.set(0);
    this.overlay = this.dialogs.open(this.magazine(), {
      ariaLabel: 'Magazine Preview',
      width: '100vw',
      height: '100dvh',
      maxWidth: '100vw',
      autoFocus: 'first-tabbable',
    });
    this.overlay.closed.subscribe(() => this.finishTurn());
  }

  protected turn(event: Event, offset: number): void {
    event.preventDefault();
    const from = this.spread();
    const to = from + offset;
    if (from === to || !this.spreads[to]) return;
    this.finishTurn();
    this.spread.set(to);
    const book = this.overlay?.overlayRef.overlayElement.querySelector<HTMLElement>('.pages');
    if (!book || !this.isBrowser) return;
    // Page content is replaced and the navigation buttons disable at the ends.
    // Keep the next arrow key inside the dialog when its focus target disappears.
    const focused = this.document.activeElement;
    if (book.contains(focused) || focused === this.document.body || to === 0 || to === this.spreads.length - 1) {
      book.parentElement?.querySelector<HTMLElement>('[role="status"]')?.focus({ preventScroll: true });
    }
    if (!this.document.defaultView?.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) return;

    this.departing.set(from);
    afterNextRender(
      () => {
        if (this.departing() !== from || this.spread() !== to || !book.isConnected) return;
        const active = animatePageTurn(book, to > from);
        this.animations = active;
        void Promise.allSettled(active.map((animation) => animation.finished)).then(() => {
          if (this.animations === active) this.finishTurn();
        });
      },
      { injector: this.injector }
    );
  }

  protected turnPage(event: MouseEvent): void {
    const target = event.target as Element;
    if (target.closest('button, a, summary, input, select, textarea, [inert]') || this.document.getSelection()?.toString()) return;
    const page = target.closest('.page');
    if (!page || event.detail > 1) return;
    this.turn(event, page.matches(':first-child') ? -1 : 1);
  }

  protected close(): void {
    this.overlay?.close();
    this.overlay = null;
  }

  protected view(section: string, label: string): void {
    this.close();
    this.section.set(section);
    this.sectionName.set(label);
    this.overlay = this.drawers.open(this.details(), { width: 448 });
  }

  protected edit(section: string): void {
    if (!this.editable()) return;
    this.close();
    this.editRequested.emit(section);
  }

  protected choose(tab: string): void {
    this.mode.set('Read');
    this.tab.set(tab);
    if (this.isBrowser) {
      const active = this.document.getElementById('marketing-os-book-tab-' + tab);
      active?.focus({ preventScroll: true });
      active?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  }

  protected preview(enabled: boolean): void {
    this.readerPreview.set(enabled);
  }

  protected async copy(text: string): Promise<void> {
    if (!this.approved() || !this.isBrowser) return;
    try {
      await this.document.defaultView!.navigator.clipboard.writeText(text);
      this.copyResult.set('Copied');
    } catch {
      this.copyResult.set('Clipboard unavailable. Select the text and copy it manually.');
    }
  }

  protected updateRules(index: number, destination?: number): void {
    if (!this.editable() || !this.canChangeRules()) return;
    const items = [...this.allRules()];
    let count = this.onPrompt();
    if (index < 0) {
      const text = this.rule().trim();
      if (!text || items.length >= this.maxRules) return;
      items.unshift(text);
      count++;
    } else {
      const removed = items.splice(index, 1)[0];
      if (!removed) return;
      if (destination !== undefined) items.splice(destination, 0, removed);
      else if (index < count) count--;
    }
    const rules = items.slice(0, count);
    const lookupRules = items.slice(count);
    this.undo.set(
      index >= 0 && destination === undefined ? { before: this.workingRules(), expected: JSON.stringify([rules, lookupRules]), saved: false } : null
    );
    this.rulesChanged.emit({ rules, lookupRules });
  }

  protected undoRemoval(): void {
    const removed = this.undo();
    if (!removed?.saved || !this.editable() || !this.canChangeRules()) return;
    this.rulesChanged.emit({ rules: removed.before.rules ?? [], lookupRules: removed.before.lookupRules ?? [] });
  }

  protected addTerm(): void {
    if (!this.editable() || !this.canChangeRules()) return;
    const avoid = this.avoid().trim();
    const use = this.useInstead().trim();
    const { rules = [], lookupRules = [], vocabulary = [] } = this.workingRules();
    if (!avoid || !use || vocabulary.length >= 24) return;
    this.rulesChanged.emit({ rules, lookupRules, vocabulary: [...vocabulary, { avoid, use }] });
  }

  protected fontStack(family: string): string {
    return `"${family.replace(/["\\]/g, '')}", sans-serif`;
  }

  private finishTurn(): void {
    for (const animation of this.animations) animation.cancel();
    this.animations = [];
    this.departing.set(null);
  }

  private initEmptyTab(): Signal<boolean> {
    return computed(() => {
      const kit = this.kit();
      const draft = this.draft();
      const none = (...parts: (string | readonly unknown[] | undefined)[]): boolean => parts.every((part) => !part?.length);
      switch (this.tab()) {
        case 'messaging':
          return none(this.ladder(), this.pillars(), draft.keyMessages.text);
        case 'visual':
          return none(kit.design, kit.colors, kit.fonts, kit.logos, kit.assets, kit.photographyStyle, kit.illustrationStyle);
        case 'voice':
          return none(draft.voice.text, kit.traits, kit.writingStyle, kit.examples, draft.terminology.text, kit.copy, kit.formatting);
        case 'rules':
          return this.ruleCount() === 0 && none(kit.claims, kit.vocabulary);
        case 'products':
          return none(kit.products, kit.features, kit.differentiators, draft.audience.text, kit.audiences, kit.links);
        default:
          return false;
      }
    });
  }
}
