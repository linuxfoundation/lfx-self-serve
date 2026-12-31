// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Component, DestroyRef, ElementRef, inject, input, PLATFORM_ID, viewChild } from '@angular/core';
import { MARKETING_OS_PRINT_LINGER_MS, MARKETING_OS_PRINT_STYLES, MARKETING_OS_PRINT_WAIT_MS } from '@lfx-one/shared/constants';
import { MarketingOsBrandBookDraft } from '@lfx-one/shared/interfaces';

import { MarketingOsBrandBookViewComponent } from '../marketing-os-brand-book-view/marketing-os-brand-book-view.component';

/**
 * The Brand Book as a printed document, saved as a PDF from the browser's print dialog. It prints from a frame that
 * holds only the document: Safari never prints a window with an open stream, and LFX One always has one open.
 */
@Component({
  selector: 'lfx-marketing-os-brand-book-print',
  imports: [MarketingOsBrandBookViewComponent],
  templateUrl: './marketing-os-brand-book-print.component.html',
})
export class MarketingOsBrandBookPrintComponent {
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  public readonly draft = input.required<MarketingOsBrandBookDraft>();
  /** Heads the first page and names the PDF. */
  public readonly heading = input.required<string>();
  /** Says which version this is, so a proposal on paper cannot pass for the approved book. */
  public readonly version = input.required<string>();

  /** See `MarketingOsBrandBookViewComponent.logos`. */
  public readonly logos = input<Record<string, string>>({});

  private readonly paper = viewChild.required<ElementRef<HTMLElement>>('paper');
  private removeFrame: (() => void) | null = null;

  public constructor() {
    inject(DestroyRef).onDestroy(() => this.removeFrame?.());
  }

  /** Opens the print dialog once the document's styles, fonts and logos are in, or after a few seconds without them. */
  public async print(): Promise<void> {
    if (!this.isBrowser) return;
    this.removeFrame?.();
    const frame = this.addFrame();
    const view = frame.contentWindow;
    const page = frame.contentDocument;
    if (!view || !page) {
      frame.remove();
      return;
    }

    const title = this.document.title;
    let linger: ReturnType<typeof setTimeout> | undefined = undefined;
    const remove = () => {
      clearTimeout(linger);
      frame.remove();
      // The page may have been given another title since.
      if (this.document.title === this.heading()) this.document.title = title;
      if (this.removeFrame === remove) this.removeFrame = null;
    };
    this.removeFrame = remove;

    const styles = this.fill(page);
    await this.settled(page, styles);
    if (this.removeFrame !== remove) return;
    // Ends what is still loading; Safari prints only an idle frame.
    view.stop();
    view.addEventListener('afterprint', remove, { once: true });
    linger = setTimeout(remove, MARKETING_OS_PRINT_LINGER_MS);
    // Chrome names the PDF from the tab, Safari from the frame.
    this.document.title = this.heading();
    view.focus();
    view.print();
  }

  /** As wide as a sheet of paper, because Safari lays the document out at the frame's own width. */
  private addFrame(): HTMLIFrameElement {
    const frame = this.document.createElement('iframe');
    frame.title = 'Print document';
    frame.tabIndex = -1;
    frame.setAttribute('aria-hidden', 'true');
    frame.setAttribute('data-testid', 'marketing-os-print-frame');
    frame.style.cssText = 'position:fixed;left:0;top:0;width:8.5in;height:11in;opacity:0;pointer-events:none;border:0';
    this.document.body.appendChild(frame);
    return frame;
  }

  /** Copies the app's styles and the document, and nothing that could run. */
  private fill(page: Document): Promise<void>[] {
    page.title = this.heading();
    page.documentElement.lang = this.document.documentElement.lang;
    page.documentElement.className = this.document.documentElement.className;
    const base = page.createElement('base');
    base.href = this.document.baseURI;
    page.head.appendChild(base);

    const loads: Promise<void>[] = [];
    this.document.head.querySelectorAll('link[rel="stylesheet"], style').forEach((source) => {
      const copy = page.importNode(source, true) as HTMLElement;
      copy.removeAttribute('onload');
      if (copy.tagName === 'LINK') {
        loads.push(
          new Promise((resolve) => {
            copy.addEventListener('load', () => resolve(), { once: true });
            copy.addEventListener('error', () => resolve(), { once: true });
          })
        );
      }
      page.head.appendChild(copy);
    });
    const rules = page.createElement('style');
    rules.textContent = MARKETING_OS_PRINT_STYLES;
    page.head.appendChild(rules);

    const paper = page.importNode(this.paper().nativeElement, true);
    paper.removeAttribute('hidden');
    page.body.appendChild(paper);
    return loads;
  }

  private async settled(page: Document, styles: Promise<void>[]): Promise<void> {
    const loaded = async () => {
      await Promise.all(styles);
      await Promise.allSettled([page.fonts?.ready, ...Array.from(page.images, (image) => image.decode?.())]);
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cap = new Promise<void>((resolve) => (timer = setTimeout(resolve, MARKETING_OS_PRINT_WAIT_MS)));
    await Promise.race([loaded(), cap]);
    clearTimeout(timer);
  }
}
