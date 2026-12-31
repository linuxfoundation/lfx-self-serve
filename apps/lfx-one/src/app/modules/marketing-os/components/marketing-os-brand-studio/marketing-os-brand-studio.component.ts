// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, output, signal, Signal } from '@angular/core';
import { MARKETING_OS_BRAND_TABS } from '@lfx-one/shared/constants';
import {
  MarketingOsBrandBookDraft,
  MarketingOsBrandBookEntry,
  MarketingOsBrandFramework,
  MarketingOsBrandKit,
  MarketingOsBrandSwatch,
  UiTabItem,
} from '@lfx-one/shared/interfaces';
import { marketingOsBookSections, marketingOsSafeUrl, marketingOsSwatch } from '@lfx-one/shared/utils';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '../../../../shared/uikit/empty-state/empty-state.component';
import { UiTabsComponent } from '../../../../shared/uikit/tabs/tabs.component';
import { MarketingOsBrandPanelComponent } from '../marketing-os-brand-panel/marketing-os-brand-panel.component';

/** A Brand Book in six tabs. Everything the book holds is on one of them, and all its text is drawn as text, never as HTML. */
@Component({
  selector: 'lfx-marketing-os-brand-studio',
  imports: [NgTemplateOutlet, MarketingOsBrandPanelComponent, UiButtonComponent, UiEmptyStateComponent, UiTabsComponent],
  templateUrl: './marketing-os-brand-studio.component.html',
  host: { class: 'flex flex-col gap-[20px]' },
})
export class MarketingOsBrandStudioComponent {
  public readonly draft = input.required<MarketingOsBrandBookDraft>();
  /** Images already read through the service, by the logo's address. A logo that is not here is shown as a link only. */
  public readonly logos = input<Record<string, string>>({});
  public readonly canEdit = input<boolean>(false);

  public readonly editRequested = output<void>();

  protected readonly tab = signal('overview');
  protected readonly kit: Signal<MarketingOsBrandKit> = computed(() => this.draft().kit ?? {});
  protected readonly framework: Signal<MarketingOsBrandFramework> = computed(() => this.draft().framework ?? { pillars: [] });
  /** Who each line of the framework is written for. */
  protected readonly ladder: Signal<{ label: string; reader: string; text: string }[]> = computed(() => {
    const { vision, mission, positioning, tagline } = this.framework();
    return [
      { label: 'Vision', reader: 'Internal', text: vision ?? '' },
      { label: 'Mission', reader: 'Internal', text: mission ?? '' },
      { label: 'Positioning', reader: 'Industry', text: positioning ?? '' },
      { label: 'Tagline', reader: 'Audience', text: tagline ?? '' },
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
  protected readonly logoCards: Signal<{ label: string; url: string; image: string | null; href: string | null }[]> = computed(() =>
    (this.kit().logos ?? []).map(({ label, url }) => ({ label, url, image: this.logos()[url] ?? null, href: marketingOsSafeUrl(url) }))
  );
  protected readonly website: Signal<string | null> = computed(() => marketingOsSafeUrl(this.kit().website));
  /** Lists of named fields, with their labels, choices and addresses already in words. */
  protected readonly records: Signal<Record<string, MarketingOsBrandBookEntry[][]>> = computed(() =>
    Object.fromEntries(marketingOsBookSections(this.draft()).flatMap((section) => (section.kind === 'records' ? [[section.key, section.records]] : [])))
  );
  protected readonly ruleCount: Signal<number> = computed(() => {
    const { rules, lookupRules, claims, vocabulary } = this.kit();
    return [rules, lookupRules, claims, vocabulary].reduce((sum, list) => sum + (list?.length ?? 0), 0);
  });
  protected readonly tabs: Signal<UiTabItem[]> = computed(() =>
    MARKETING_OS_BRAND_TABS.map((tab) => (tab.value === 'rules' && this.ruleCount() ? { ...tab, count: this.ruleCount() } : { ...tab }))
  );
  /** The version has nothing for the open tab. */
  protected readonly emptyTab: Signal<boolean> = this.initEmptyTab();

  protected fontStack(family: string): string {
    return `"${family.replace(/["\\]/g, '')}", sans-serif`;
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
          return this.ruleCount() === 0;
        case 'products':
          return none(kit.products, kit.features, kit.differentiators, draft.audience.text, kit.audiences, kit.links);
        default:
          return false;
      }
    });
  }
}
