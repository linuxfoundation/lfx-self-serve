// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Component, computed, DestroyRef, inject, input, PLATFORM_ID, signal } from '@angular/core';
import { MARKETING_OS_LF_LOGOS } from '@lfx-one/shared/constants';
import { MarketingOsBrandBookDraft } from '@lfx-one/shared/interfaces';
import { marketingOsSafeUrl } from '@lfx-one/shared/utils';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiSearchInputComponent } from '../../../../shared/uikit/search-input/search-input.component';
import { MarketingOsBrandPanelComponent } from '../marketing-os-brand-panel/marketing-os-brand-panel.component';
import { approvedMaterials, mediaKit } from './materials';

@Component({
  selector: 'lfx-marketing-os-brand-materials',
  imports: [UiButtonComponent, UiSearchInputComponent, MarketingOsBrandPanelComponent],
  templateUrl: './marketing-os-brand-materials.component.html',
  host: { class: 'flex min-w-0 flex-col gap-[20px]' },
})
export class MarketingOsBrandMaterialsComponent {
  public readonly approved = input.required<MarketingOsBrandBookDraft>();
  public readonly today = input.required<string>();
  public readonly logos = input<Record<string, string>>({});
  public readonly version = input<number | undefined>();
  private readonly document = inject(DOCUMENT);
  private readonly destroyed = inject(DestroyRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  protected readonly safeUrl = marketingOsSafeUrl;
  protected readonly search = signal('');
  protected readonly feedback = signal('');
  protected readonly preparing = signal(false);
  protected readonly matches = computed(() => {
    const terms = this.search().trim().toLowerCase().split(/\s+/);
    const matches = (...parts: (string | undefined)[]) => terms.every((term) => parts.join(' ').toLowerCase().includes(term));
    const approved = approvedMaterials(this.approved(), this.today());
    const logos = approved.logos.filter((l) => matches('logo', l.label, l.url.split(/[?#]/)[0]));
    const copy = approved.copy.filter((l) => matches(l.label, l.text));
    const assets = approved.assets.filter((a) => matches(a.kind, a.label, a.purpose, a.audience, a.usage, a.attribution, a.partner, a.text));
    const links = approved.links.filter((l) => matches(l.label));
    return { logos, copy, assets, links, count: copy.length + logos.length + assets.length + links.length };
  });

  protected async copy(text: string): Promise<void> {
    if (!this.isBrowser) return;
    try {
      await this.document.defaultView!.navigator.clipboard.writeText(text);
      this.feedback.set('Copied');
    } catch {
      this.feedback.set('Clipboard unavailable. Select the text and copy it manually.');
    }
  }

  protected async downloadKit(): Promise<void> {
    if (this.preparing() || !this.isBrowser) return;
    this.feedback.set('');
    this.preparing.set(true);
    const book = this.approved();
    const version = this.version();
    const today = () => new Date().toISOString().slice(0, 10);
    const now = today();
    const kit = mediaKit(book, now);
    try {
      const { default: Zip } = await import('jszip');
      const zip = new Zip();
      const missing: string[] = [];
      // Only gateway blobs and exact bundled LF artwork can enter the archive.
      for (const [i, item] of kit.logos.entries()) {
        const image = this.logos()[item.url];
        const bundled = !!image && image === MARKETING_OS_LF_LOGOS.get(item.url);
        if (!image?.startsWith('blob:') && !bundled) {
          missing.push(item.label);
          continue;
        }
        try {
          const response = await fetch(image);
          const blob = await response.blob();
          const format = bundled && blob.type === 'image/svg+xml' ? 'svg' : blob.type.match(/^image\/(png|jpeg|webp|gif)$/)?.[1];
          if (!response.ok || !format || !blob.size) {
            missing.push(item.label);
            continue;
          }
          zip.file('logos/' + (i + 1) + '-' + item.label.replace(/[^a-zA-Z0-9_-]+/g, '-') + '.' + format, await blob.arrayBuffer());
        } catch {
          missing.push(item.label);
        }
      }
      const source = 'Source: Brand Book' + (version ? ' v' + version : '');
      const absent = missing.length ? '\n\nLogos not included: ' + missing.join(', ') : '';
      zip.file('media-kit.txt', kit.text + absent + '\n\n' + source + '\n');
      const archive = await zip.generateAsync({ type: 'blob' });
      if (this.destroyed.destroyed) return;
      if (this.approved() !== book || this.version() !== version || today() !== now) {
        this.feedback.set('The approved materials changed. Download the kit again.');
        return;
      }
      const link = this.document.createElement('a');
      link.download = 'media-kit' + (version ? '-v' + version : '') + '.zip';
      link.href = URL.createObjectURL(archive);
      try {
        link.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      }
      this.feedback.set(missing.length ? 'The kit lists the addresses of logos that could not be included.' : 'Media kit downloaded.');
    } catch {
      this.feedback.set('The media kit couldn’t be prepared. Try again.');
    } finally {
      this.preparing.set(false);
    }
  }
}
