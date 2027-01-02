// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { OverlayContainer } from '@angular/cdk/overlay';
import { PLATFORM_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { MarketingOsBrandBookDraft, MarketingOsBrandBookRevision, MarketingOsBrandBookState } from '@lfx-one/shared/interfaces';
import { MarketingOsChatService } from '@services/marketing-os-chat.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { Observable, of, Subject, takeUntil, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MarketingOsBrandBookComponent } from './marketing-os-brand-book.component';

describe('MarketingOsBrandBookComponent', () => {
  const field = (text: string) => ({ text, excerpt: null });
  const draft: MarketingOsBrandBookDraft = {
    summary: field('A summary'),
    audience: field('Developers'),
    voice: field('Plain'),
    keyMessages: field('Open'),
    terminology: field('Project'),
    kit: { colors: [{ name: 'Ink', value: '#0A1B2C' }] },
  };
  const source = { title: 'Website', text: 'Text' };
  const revision = (id: string, more: Partial<MarketingOsBrandBookRevision> = {}): MarketingOsBrandBookRevision => ({
    id,
    createdAt: '2026-03-01T00:00:00Z',
    approvedAt: null,
    declinedAt: null,
    declineNote: null,
    baseId: 'now',
    source,
    draft,
    ...more,
  });
  const book = (more: Partial<MarketingOsBrandBookState> = {}): MarketingOsBrandBookState => ({
    foundationName: 'Example',
    current: {
      id: 'now',
      approvedAt: '2026-02-01T00:00:00Z',
      guidance: { summary: 'A summary', audience: 'Developers', voice: 'Plain', keyMessages: 'Open', terminology: 'Project', kit: draft.kit },
    },
    privateDraft: null,
    revisions: [revision('now', { approvedAt: '2026-02-01T00:00:00Z', baseId: null })],
    canManage: true,
    ...more,
  });
  const mine = { id: 'mine', revision: 3, updatedAt: '2026-03-02T00:00:00Z', baseId: 'now', origin: 'manual' as const, source, draft };

  const status = signal('ready');
  const generation = signal(1);
  const ended$ = new Subject<void>();
  const marketingOs = {
    session: signal({ features: { brand: true }, foundation: { id: 'tlf' } }),
    status,
    generation,
    ended$,
    getLogo: vi.fn(),
    getBrandBook: vi.fn(),
    downloadBrandBook: vi.fn(),
    readWebsite: vi.fn(),
    generateFromWebsite: vi.fn(),
    generateDraft: vi.fn(),
    saveDraft: vi.fn(),
    submitDraft: vi.fn(),
    discardDraft: vi.fn(),
    approveRevision: vi.fn(),
    declineRevision: vi.fn(),
    restorePrivateDraft: vi.fn(),
    requestBrandAccess: vi.fn(),
    failure: (_error: unknown, message: string) => ({ code: 'UNKNOWN', message, status: 0 }),
  };
  const chat = { chooseBrandManager: vi.fn(), prepareBrandBuild: vi.fn() };
  let fixture: ComponentFixture<MarketingOsBrandBookComponent>;

  // Dialogs are drawn in the overlay, outside the component.
  const find = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const canUnload = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
  const press = async (id: string) => {
    if (['marketing-os-brand-edit', 'marketing-os-brand-pdf', 'marketing-os-brand-html'].includes(id) && !find(id)) {
      await press('marketing-os-brand-more');
    }
    const element = find(id);
    (element?.querySelector('button') ?? element)?.click();
    await fixture.whenStable();
  };
  const type = async (id: string, text: string) => {
    const control = find(id)?.querySelector('input, textarea') as HTMLInputElement;
    control.value = text;
    control.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const show = async (state: MarketingOsBrandBookState) => {
    marketingOs.getBrandBook.mockReturnValue(of(state));
    fixture = TestBed.createComponent(MarketingOsBrandBookComponent);
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
  };
  const tab = async (value: string) => {
    find(`ui-tab-${value}`)?.click();
    await fixture.whenStable();
  };
  /** The page itself. The paper copy beside it holds the same words. */
  const studio = () => document.querySelector<HTMLElement>('lfx-marketing-os-brand-studio');
  const startFromSource = async () => {
    await press('marketing-os-brand-more');
    await press('marketing-os-brand-source');
  };
  const review = async () => {
    await press('marketing-os-draft-review');
    await vi.waitFor(() => expect(find('marketing-os-compare-draft')).not.toBeNull());
  };
  const choose = async (id: string) => {
    fixture.componentInstance['choose'](id);
    await fixture.whenStable();
  };

  beforeEach(() => {
    vi.resetAllMocks();
    status.set('ready');
    generation.set(1);
    marketingOs.session.set({ features: { brand: true }, foundation: { id: 'tlf' } });
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: MarketingOsService, useValue: marketingOs }, { provide: MarketingOsChatService, useValue: chat }],
    });
  });

  afterEach(() => {
    fixture.destroy();
    TestBed.inject(OverlayContainer).ngOnDestroy();
    vi.restoreAllMocks();
  });

  it('keeps draft ages and approved version numbers distinct in history', async () => {
    const createdAt = new Date(Date.now() - 2 * 3_600_000).toISOString();
    const state = book({ privateDraft: { ...mine, updatedAt: createdAt } });
    state.revisions.push(revision('older', { createdAt, declinedAt: createdAt }));
    await show(state);
    expect(find('marketing-os-draft-card')?.textContent).toContain('Saved · 2 hr ago');
    await startFromSource();
    const history = document.querySelector('[data-dd-action-name="Marketing OS brand history"]');
    expect(history?.textContent).toContain('Version 1');
    expect(history?.textContent).toContain('Draft · 2 hr ago');
    expect(history?.textContent).toContain('Declined');
  });

  it('shows the approved book with its colors, and nothing to change for a reader', async () => {
    await show(book({ canManage: false }));
    expect(find('marketing-os-brand-name')?.textContent?.trim()).toBe('Example');
    expect(find('marketing-os-brand-status')?.textContent).toContain('Approved');
    expect(find('marketing-os-book-overview')?.textContent).toContain('A summary');
    await tab('visual');
    expect(find('marketing-os-swatch')?.textContent).toContain('#0A1B2C');

    expect(find('marketing-os-brand-edit')).toBeNull();
    expect(find('marketing-os-edit-identity')).toBeNull();
    expect(find('marketing-os-draft-card')).toBeNull();
    await press('marketing-os-brand-more');
    expect(find('marketing-os-brand-html')).not.toBeNull();
    expect(find('marketing-os-brand-source')?.textContent).toContain('Version details');
    expect(find('marketing-os-brand-pdf')).not.toBeNull();
  });

  it('offers to try again when the book cannot be read', async () => {
    marketingOs.getBrandBook.mockReturnValue(throwError(() => new Error('down')));
    fixture = TestBed.createComponent(MarketingOsBrandBookComponent);
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
    expect(find('marketing-os-brand-load-error')).not.toBeNull();
  });

  it('saves a first draft against the approved version, and a later one against its own last save', async () => {
    marketingOs.saveDraft.mockReturnValue(of({ privateDraft: mine }));
    await show(book());
    await press('marketing-os-brand-edit');
    await type('marketing-os-editor-chapter.summary', 'Rewritten');
    await press('marketing-os-editor-save');
    expect(marketingOs.saveDraft.mock.calls[0][0]).toMatchObject({
      previous: null,
      expectedCurrentId: 'now',
      origin: 'manual',
      source,
      draft: { summary: { text: 'Rewritten', excerpt: null }, kit: draft.kit },
    });

    await press('marketing-os-brand-edit');
    await type('marketing-os-editor-chapter.summary', 'A second change');
    await press('marketing-os-editor-save');
    expect(marketingOs.saveDraft.mock.calls[1][0]).toMatchObject({ previous: { draftId: 'mine', revision: 3 }, expectedCurrentId: 'now' });
  });

  it('keeps the text after a failed save and repeats the same request for the same text', async () => {
    marketingOs.saveDraft.mockReturnValue(throwError(() => new Error('lost')));
    await show(book());
    await press('marketing-os-brand-edit');
    await type('marketing-os-editor-chapter.summary', 'Rewritten');
    await press('marketing-os-editor-save');
    await press('marketing-os-editor-save');
    await type('marketing-os-editor-chapter.summary', 'Rewritten again');
    await press('marketing-os-editor-save');
    const ids = marketingOs.saveDraft.mock.calls.map(([request]) => request.requestId);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
    expect(find('marketing-os-brand-problem')?.textContent).toContain('Your text is still here');
    expect(canUnload()).toBe(false);
  });

  it('repeats the same request for a row that was just added', async () => {
    marketingOs.saveDraft.mockReturnValue(throwError(() => new Error('lost')));
    await show(book());
    await press('marketing-os-brand-edit');
    await press('marketing-os-editor-add-copy');
    await type('marketing-os-editor-copy.0.audience', 'Developers');
    await type('marketing-os-editor-copy.0.purpose', 'Website');
    await type('marketing-os-editor-copy.0.text', 'Build in the open');
    await press('marketing-os-editor-save');
    await press('marketing-os-editor-save');
    const [first, second] = marketingOs.saveDraft.mock.calls.map(([request]) => request);
    expect(first.draft.kit.copy[0].id).toMatch(/^[0-9a-f-]{36}$/);
    expect(second).toEqual(first);
  });

  it('marks a wrong field instead of saving', async () => {
    await show(book());
    await press('marketing-os-brand-edit');
    await type('marketing-os-editor-colors.0.value', 'blue');
    await press('marketing-os-editor-save');
    expect(marketingOs.saveDraft).not.toHaveBeenCalled();
    expect(find('marketing-os-editor-colors.0.value')?.textContent).toContain('hex value');
  });

  it('asks before unsaved text is lost', async () => {
    await show(book());
    expect(fixture.componentInstance.canLeave()).toBe(true);
    await press('marketing-os-brand-edit');
    await type('marketing-os-editor-chapter.summary', 'Rewritten');
    const left = fixture.componentInstance.canLeave();
    await fixture.whenStable();
    await press('marketing-os-confirm-leave');
    expect(await left).toBe(true);
  });

  it('guards reload and tab close only until edits are saved or discarded', async () => {
    marketingOs.saveDraft.mockReturnValue(of({ privateDraft: mine }));
    await show(book());
    expect(canUnload()).toBe(true);
    await press('marketing-os-brand-edit');
    expect(canUnload()).toBe(true);
    await type('marketing-os-editor-chapter.summary', 'Rewritten');
    expect(canUnload()).toBe(false);
    expect(find('marketing-os-confirm-leave')).toBeNull();
    expect(marketingOs.saveDraft).not.toHaveBeenCalled();
    await press('marketing-os-editor-save');
    expect(canUnload()).toBe(true);

    await press('marketing-os-brand-edit');
    await type('marketing-os-editor-chapter.summary', 'Another edit');
    expect(canUnload()).toBe(false);
    await press('marketing-os-editor-cancel');
    await press('marketing-os-confirm-leave');
    expect(canUnload()).toBe(true);
  });

  it('guards an in-flight comparison save even without a dirty editor', async () => {
    const pending = new Subject<{ privateDraft: typeof mine }>();
    marketingOs.saveDraft.mockReturnValue(pending);
    await show(book({ privateDraft: { ...mine, baseId: 'old' } }));
    await review();
    expect(canUnload()).toBe(true);
    await press('marketing-os-save-choices');
    expect(canUnload()).toBe(false);
    pending.next({ privateDraft: mine });
    await fixture.whenStable();
    expect(canUnload()).toBe(true);
  });

  it('never asks the browser to stay during server rendering', async () => {
    TestBed.overrideProvider(PLATFORM_ID, { useValue: 'server' });
    await show(book());
    fixture.componentInstance['unsaved'].set(true);
    expect(canUnload()).toBe(true);
  });

  it('releases the unload guard when the workspace changes or the page is destroyed', async () => {
    await show(book());
    await press('marketing-os-brand-edit');
    await type('marketing-os-editor-chapter.summary', 'Rewritten');
    expect(canUnload()).toBe(false);
    generation.set(2);
    expect(canUnload()).toBe(true);
    generation.set(1);
    expect(canUnload()).toBe(false);
    fixture.destroy();
    expect(canUnload()).toBe(true);
  });

  it('lets go of the page when the access changed, whatever is unsaved or being saved', async () => {
    marketingOs.saveDraft.mockReturnValue(new Subject());
    await show(book());
    await press('marketing-os-brand-edit');
    await type('marketing-os-editor-chapter.summary', 'Rewritten');
    await press('marketing-os-editor-save');
    expect(fixture.componentInstance.canLeave()).toBe(false);
    expect(canUnload()).toBe(false);
    status.set('denied');
    expect(fixture.componentInstance.canLeave()).toBe(true);
    expect(canUnload()).toBe(true);
  });

  it.each(['pending', 'emitted'])('ignores review data after teardown in the same session (response %s)', async (phase) => {
    TestBed.overrideProvider(ActivatedRoute, { useValue: { snapshot: { queryParamMap: convertToParamMap({ review: 'waiting' }) } } });
    const late = new Subject<MarketingOsBrandBookState>();
    marketingOs.getBrandBook.mockReturnValue(late);
    fixture = TestBed.createComponent(MarketingOsBrandBookComponent);
    await fixture.whenStable();
    const page = fixture.componentInstance;
    const response = book({ revisions: [revision('waiting')] });
    if (phase === 'emitted') late.next(response);
    fixture.destroy();
    expect(late.observed).toBe(false);
    if (phase === 'pending') late.next(response);
    await Promise.resolve();
    expect(page['chosenId']()).toBeNull();
    expect(page['book']()).toBeNull();
    expect(TestBed.inject(OverlayContainer).getContainerElement().childElementCount).toBe(0);
  });

  it('shows nothing that was read in a session that has ended, and closes its open question', async () => {
    const late = new Subject<MarketingOsBrandBookState>();
    marketingOs.getBrandBook.mockReturnValue(late);
    fixture = TestBed.createComponent(MarketingOsBrandBookComponent);
    document.body.appendChild(fixture.nativeElement);
    generation.set(2);
    late.next(book());
    await fixture.whenStable();
    expect(studio()).toBeNull();
    fixture.destroy();

    await show(book({ privateDraft: mine }));
    await review();
    await press('marketing-os-brand-discard');
    expect(find('marketing-os-confirm-discard')).not.toBeNull();
    fixture.destroy();
    await vi.waitFor(() => expect(find('marketing-os-confirm-discard')).toBeNull());
    await vi.waitFor(() => expect(find('marketing-os-compare-draft')).toBeNull());
    expect(marketingOs.discardDraft).not.toHaveBeenCalled();
  });

  it.each([
    ['absent', {}, false],
    ['false', { canReadWebsite: false }, false],
    ['true', { canReadWebsite: true }, true],
  ])('offers to read a web page only when the service can: %s', async (_name, more, offered) => {
    await show(book(more));
    await startFromSource();
    expect(!!find('marketing-os-website-url')).toBe(offered);
    expect(find('marketing-os-source-text')).not.toBeNull();
  });

  describe('logos', () => {
    const logo = (name: string) => ({ label: name, url: `https://brand.example/${name}.png` });
    const kit = { logos: [logo('main'), logo('small')] };
    const withLogos = (more: Partial<MarketingOsBrandBookState>) => {
      const state = book(more);
      return { ...state, current: { ...state.current!, guidance: { ...state.current!.guidance, kit } } };
    };
    const images = (root: ParentNode | null = document) => [...(root?.querySelectorAll('img') ?? [])].map((image) => image.getAttribute('src'));
    let revoked: string[];

    beforeEach(() => {
      revoked = [];
      let made = 0;
      vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:logo-${++made}`);
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation((address) => void revoked.push(address));
    });

    it('come through the service, one at a time, and one it refuses stays a link', async () => {
      const first = new Subject<Blob>();
      marketingOs.getLogo.mockReturnValueOnce(first).mockReturnValueOnce(throwError(() => new Error('refused')));
      await show(withLogos({ canDownloadLogos: true }));
      expect(marketingOs.getLogo.mock.calls).toEqual([[{ approvedId: 'now', url: logo('main').url }]]);
      first.next(new Blob(['png']));
      first.complete();
      await fixture.whenStable();
      expect(marketingOs.getLogo).toHaveBeenCalledTimes(2);
      await tab('visual');
      expect(images(studio())).toEqual(['blob:logo-1']);
      const links = [...find('marketing-os-book-visual')!.querySelectorAll('a')].map((link) => link.href);
      expect(links).toEqual([logo('main').url, logo('small').url]);

      fixture.destroy();
      expect(revoked).toEqual(['blob:logo-1']);
    });

    it.each([
      ['the session ends', () => ended$.next()],
      ['only the generation has moved', () => undefined],
    ])('stop with their session: the next one is never asked for when %s', async (_name, end) => {
      const cancelled = vi.fn();
      const first = new Subject<Blob>();
      // As the service does it: the request that runs completes silently when its session ends.
      marketingOs.getLogo.mockImplementation(
        () =>
          new Observable<Blob>((observer) => {
            const running = first.pipe(takeUntil(ended$)).subscribe(observer);
            return () => {
              cancelled();
              running.unsubscribe();
            };
          })
      );
      await show(withLogos({ canDownloadLogos: true }));
      expect(marketingOs.getLogo).toHaveBeenCalledTimes(1);

      generation.set(2);
      end();
      first.complete();
      await fixture.whenStable();
      expect(cancelled).toHaveBeenCalledTimes(1);
      expect(marketingOs.getLogo).toHaveBeenCalledTimes(1);
      expect(images()).toEqual([]);
    });

    it('stop when only the end of the session is told', async () => {
      marketingOs.getLogo.mockImplementation(() => new Subject<Blob>().pipe(takeUntil(ended$)));
      await show(withLogos({ canDownloadLogos: true }));
      ended$.next();
      await fixture.whenStable();
      expect(marketingOs.getLogo).toHaveBeenCalledTimes(1);
    });

    it('are read only where a limited service allows it', async () => {
      marketingOs.getLogo.mockReturnValue(of(new Blob(['png'])));
      await show(withLogos({ previewLogos: [logo('small').url] }));
      expect(marketingOs.getLogo.mock.calls.map(([request]) => request.url)).toEqual([logo('small').url]);
    });

    it.each(['tlf', 'other'])('only resolves exact bundled logo URLs in the approved TLF book for %s', async (id) => {
      marketingOs.session.set({ features: { brand: true }, foundation: { id } });
      const state = withLogos({ canManage: false });
      const url = 'https://www.linuxfoundation.org/hubfs/lf-stacked-color.svg';
      state.current.guidance.kit = {
        logos: [
          { label: 'Unavailable', url: url + '?other' },
          { label: 'Main', url },
        ],
      };
      await show(state);
      expect(find('marketing-os-brand-logo')?.getAttribute('src')).toBe(id === 'tlf' ? '/images/brands/lf-stacked-color.svg' : undefined);
      expect(marketingOs.getLogo).not.toHaveBeenCalled();
    });

    it.each(['lf-stacked-white', 'lf-horizontal-white', 'lf-stacked-color'])('uses a dark header background only for reverse marks (%s)', async (name) => {
      marketingOs.session.set({ features: { brand: true }, foundation: { id: 'tlf' } });
      const state = withLogos({ canManage: false });
      state.current.guidance.kit = { logos: [logo('unavailable'), { label: 'Main', url: `https://www.linuxfoundation.org/hubfs/${name}.svg` }] };
      await show(state);
      const image = find('marketing-os-brand-logo');
      expect(image?.getAttribute('src')).toBe(`/images/brands/${name}.svg`);
      expect(image?.classList.contains('bg-ui-neutral-900')).toBe(name.endsWith('-white'));
    });

    it('never loads remote logos directly', async () => {
      await show(withLogos({}));
      expect(marketingOs.getLogo).not.toHaveBeenCalled();
      expect(images()).toEqual([]);
      await tab('visual');
      expect(images()).toEqual([]);
      expect(find('marketing-os-logo-card')?.querySelector('a')?.href).toBe(logo('main').url);
    });

    it('never uses a private logo as an approved asset while comparing drafts', async () => {
      marketingOs.getLogo.mockReturnValue(of(new Blob(['png'])));
      const privateLogo = logo('private');
      await show(withLogos({ canDownloadLogos: true, privateDraft: { ...mine, draft: { ...draft, kit: { logos: [privateLogo] } } } }));
      await tab('visual');
      await review();
      expect(images(studio())).toHaveLength(2);
      expect(marketingOs.getLogo).toHaveBeenCalledTimes(2);
      expect(marketingOs.getLogo).not.toHaveBeenCalledWith(expect.objectContaining({ url: privateLogo.url }));
    });
  });

  describe('a complete Brand Book from one website', () => {
    const model = 'example/model';
    const website = { canGenerateFromWebsite: true, draftModel: { provider: 'openrouter', models: [model] } };
    const url = 'https://www.example.org/';
    it.each([{ canManage: false, canGenerateFromWebsite: true }, { canGenerateFromWebsite: false }, {}])(
      'requires both management access and capability %j',
      async (access) => {
        await show(book(access));
        expect(find('marketing-os-brand-create-website')).toBeNull();
      }
    );

    it('hands an editable request to Brand Manager without sending, generating or saving', async () => {
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      await show(book({ ...website, current: null, revisions: [] }));
      await press('marketing-os-brand-create-website');
      await type('marketing-os-website-url', url);
      await press('marketing-os-website-generate');
      expect(chat.prepareBrandBuild).toHaveBeenCalledWith({
        model,
        provider: 'openrouter',
        expectedCurrentId: null,
        prompt: 'Build the brand book from ' + url,
      });
      expect(chat.chooseBrandManager).toHaveBeenCalledOnce();
      expect(navigate).toHaveBeenCalledOnce();
      expect(marketingOs.generateFromWebsite).not.toHaveBeenCalled();
      expect(marketingOs.saveDraft).not.toHaveBeenCalled();
    });

    it('protects existing private work on rebuild', async () => {
      await show(book({ ...website, privateDraft: mine }));
      await startFromSource();
      await press('marketing-os-website-generate');
      expect(chat.prepareBrandBuild).not.toHaveBeenCalled();
      expect(marketingOs.saveDraft).not.toHaveBeenCalled();
    });
  });

  it('starts a draft from a web page, names the outside model, and keeps the approved brand details', async () => {
    const generated = { ...draft, summary: { text: 'New', excerpt: 'New' }, kit: undefined };
    marketingOs.readWebsite.mockReturnValue(of({ source: { ...source, url: 'https://www.example/' }, shortened: true, mainOnly: false }));
    marketingOs.generateDraft.mockReturnValue(of({ draft: generated, model: 'example/model' }));
    marketingOs.saveDraft.mockReturnValue(of({ privateDraft: mine }));
    await show(book({ canReadWebsite: true, draftModel: { provider: 'OpenRouter', models: ['example/model'] } }));
    await startFromSource();
    expect(find('marketing-os-draft-model')?.textContent).toContain('example/model at OpenRouter');
    await type('marketing-os-website-url', 'https://www.example/');
    await press('marketing-os-website-read');
    expect(find('marketing-os-website-notice')?.textContent).toContain('only its beginning');
    await press('marketing-os-generate');
    expect(marketingOs.generateDraft).toHaveBeenCalledWith({ source: { ...source, url: 'https://www.example/' }, model: 'example/model' });

    await press('marketing-os-editor-save');
    expect(marketingOs.saveDraft.mock.calls[0][0]).toMatchObject({ origin: 'source', draft: { summary: { text: 'New' }, kit: draft.kit } });
  });

  it('approves the exact pending comparison in one action, including removals', async () => {
    marketingOs.approveRevision.mockReturnValue(of({ current: {} }));
    await show(book({ revisions: [revision('new', { authoredByMe: true, draft: { ...draft, kit: undefined } })] }));
    await press('marketing-os-review-pending');
    expect(find('marketing-os-brand-removed')?.textContent).toContain('Colors');
    expect(find('marketing-os-review-requester')?.textContent).toContain('You');
    expect(find('marketing-os-review-unchanged')?.textContent).toContain('A summary');
    expect(find('marketing-os-review-unchanged')?.textContent).not.toContain('Ink');
    expect(find('marketing-os-review-unchanged')?.hasAttribute('open')).toBe(false);
    const updated = book();
    updated.current = { ...updated.current!, id: 'new', guidance: { ...updated.current!.guidance, kit: undefined } };
    updated.revisions = [revision('new', { approvedAt: '2026-03-02T00:00:00Z', draft: { ...draft, kit: undefined } })];
    marketingOs.getBrandBook.mockReturnValue(of(updated));
    await press('marketing-os-brand-approve');
    expect(find('marketing-os-brand-removed')?.textContent).toContain('Colors');
    expect(find('marketing-os-brand-approve')).toBeNull();
    expect(marketingOs.approveRevision).toHaveBeenCalledExactlyOnceWith({
      revisionId: 'new',
      expectedCurrentId: 'now',
      confirm: true,
      reviewedRevisionId: 'new',
    });
  });

  it('requires an explicit rejection, with an optional reason', async () => {
    marketingOs.declineRevision.mockReturnValue(of({ revision: revision('new') }));
    await show(book({ revisions: [revision('new')] }));
    await press('marketing-os-review-pending');
    await press('marketing-os-brand-decline');
    expect(marketingOs.declineRevision).not.toHaveBeenCalled();
    await press('marketing-os-confirm-decline');
    expect(marketingOs.declineRevision).toHaveBeenCalledExactlyOnceWith({ revisionId: 'new', expectedCurrentId: 'now', note: null, confirm: true });
  });

  it('restores a previous approval only as private work', async () => {
    marketingOs.restorePrivateDraft.mockReturnValue(of({ privateDraft: mine }));
    await show(book({ revisions: [revision('old', { approvedAt: '2026-01-11T00:00:00Z' })] }));
    await startFromSource();
    await press('marketing-os-brand-restore');
    expect(marketingOs.restorePrivateDraft).not.toHaveBeenCalled();
    await press('marketing-os-confirm-restore');
    expect(marketingOs.restorePrivateDraft).toHaveBeenCalledExactlyOnceWith({ revisionId: 'old', expectedCurrentId: 'now' });
    expect(marketingOs.submitDraft).not.toHaveBeenCalled();
    expect(find('marketing-os-draft-card')).not.toBeNull();
  });

  it('declines with a reason', async () => {
    marketingOs.declineRevision.mockReturnValue(of({ revision: revision('new') }));
    await show(book({ revisions: [revision('new')] }));
    await choose('new');
    await press('marketing-os-brand-decline');
    await type('marketing-os-decline-note', 'Shorter, please');
    await press('marketing-os-confirm-decline');
    await vi.waitFor(() =>
      expect(marketingOs.declineRevision).toHaveBeenCalledWith({ revisionId: 'new', expectedCurrentId: 'now', note: 'Shorter, please', confirm: true })
    );
  });

  it('sends the saved draft for review, but not one made from a replaced book', async () => {
    marketingOs.submitDraft.mockReturnValue(of({ revision: revision('sent') }));
    await show(book({ privateDraft: mine }));
    await review();
    await press('marketing-os-brand-submit');
    expect(marketingOs.submitDraft).toHaveBeenCalledExactlyOnceWith({ draftId: 'mine', revision: 3, expectedCurrentId: 'now', confirm: true });
    await vi.waitFor(() => expect(find('marketing-os-compare-draft')).toBeNull());
    fixture.destroy();

    await show(book({ privateDraft: { ...mine, baseId: 'old' } }));
    expect(find('marketing-os-draft-outdated')).not.toBeNull();
    await review();
    expect(find('marketing-os-brand-submit')).toBeNull();
    marketingOs.saveDraft.mockReturnValue(of({ privateDraft: mine }));
    await press('marketing-os-save-choices');
    expect(marketingOs.saveDraft).toHaveBeenCalledWith(expect.objectContaining({ expectedCurrentId: 'now', previous: { draftId: 'mine', revision: 3 } }));
  });

  it('names the approved version by its number, and asks the Brand Manager about it', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const state = book();
    await show({ ...state, current: { ...state.current!, version: 38 } });
    expect(find('marketing-os-brand-version')?.textContent).toContain('Version 38');
    await press('marketing-os-ask-brand-manager');
    expect(chat.chooseBrandManager).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(['../../chat'], expect.objectContaining({ queryParamsHandling: 'preserve' }));
  });

  it('opens another version from the menu beside the name', async () => {
    await show(book({ revisions: [revision('new', { draft: { ...draft, summary: field('Newer words') } })] }));
    await press('marketing-os-brand-version');
    await press('marketing-os-brand-version-new');
    expect(find('marketing-os-brand-status')?.textContent).toContain('Approved');
    expect(studio()?.textContent).not.toContain('Newer words');
    await vi.waitFor(() => expect(find('marketing-os-compare-version')?.textContent).toContain('Newer'));
    expect(find('marketing-os-compare-version')?.getAttribute('data-dd-privacy')).toBe('mask');
    expect(find('marketing-os-compare-version')?.getAttribute('data-dd-action-name')).toBe('Marketing OS version comparison');
  });

  describe('the private draft', () => {
    const changed = { ...mine, draft: { ...draft, summary: field('A better summary'), voice: field('Warm') } };

    it('is announced over the approved book, and put away without losing it', async () => {
      await show(book({ privateDraft: changed }));
      expect(find('marketing-os-draft-basis')?.textContent).toContain('Only you can see it');
      expect(find('marketing-os-draft-count')?.textContent).toContain('2 fields changed');
      expect(find('marketing-os-draft-preview')?.textContent).toContain('A better summary');
      const identity = find('marketing-os-book-overview')?.querySelector('lfx-marketing-os-brand-panel');
      expect(identity?.textContent).toContain('A summary');
      expect(identity?.textContent).not.toContain('A better summary');
      await press('marketing-os-draft-keep');
      expect(find('marketing-os-draft-preview')).toBeNull();
      expect(marketingOs.discardDraft).not.toHaveBeenCalled();
      await review();
      expect(find('marketing-os-draft-edit')).not.toBeNull();
    });

    it.each([
      ['the session ends', () => ended$.next()],
      ['the page is taken away', () => fixture.destroy()],
    ])('leaves no compared wording behind when %s, with no time to slide out', async (_name, end) => {
      await show(book({ privateDraft: changed }));
      await review();
      const host = document.querySelector('lfx-ui-drawer') as HTMLElement;
      host.getAnimations = () => [{ finished: new Promise<never>(() => undefined) } as unknown as Animation];
      host.style.animationDuration = '5s';
      await press('marketing-os-brand-discard');
      expect(host.textContent).toContain('better');
      end();
      // Nothing is awaited here: this is the same task.
      expect(host.isConnected).toBe(false);
      expect(find('marketing-os-compare-draft')).toBeNull();
      expect(find('marketing-os-confirm-discard')).toBeNull();
      expect(marketingOs.discardDraft).not.toHaveBeenCalled();
    });

    it('slides the comparison out when the person closes it', async () => {
      await show(book({ privateDraft: changed }));
      await review();
      const host = document.querySelector('lfx-ui-drawer') as HTMLElement;
      let finish = () => undefined as void;
      host.getAnimations = () => [{ finished: new Promise<void>((resolve) => (finish = resolve)) } as unknown as Animation];
      host.style.animationDuration = '5s';
      await press('marketing-os-draft-edit');
      expect(host.isConnected).toBe(true);
      expect(host.classList.contains('is-leaving')).toBe(true);
      finish();
      await vi.waitFor(() => expect(host.isConnected).toBe(false));
    });

    it('is compared with the approved book, field by field', async () => {
      await show(book({ privateDraft: changed }));
      await review();
      const fields = [...document.querySelectorAll('[data-testid="marketing-os-field-change"]')];
      expect(fields).toHaveLength(2);
      expect(fields[0].closest('[data-dd-privacy="mask"]')).toBe(find('marketing-os-compare-draft'));
      expect(fields[0].closest('[data-dd-action-name]')?.getAttribute('data-dd-action-name')).toBe('Marketing OS draft comparison');
      expect(fields[0].querySelector('ins,del')).toBeNull();
      expect(fields[0].querySelector('[data-testid="marketing-os-wording-before"] p')?.textContent).toBe('A summary');
      expect(fields[0].querySelector('[data-testid="marketing-os-wording-after"] p')?.textContent).toBe('A better summary');
      expect(fields[1].querySelector('[data-testid="marketing-os-wording-before"] p')?.textContent).toBe('Plain');
      expect(fields[1].querySelector('[data-testid="marketing-os-wording-after"] p')?.textContent).toBe('Warm');

      await press('marketing-os-draft-edit');
      await vi.waitFor(() => expect(find('marketing-os-compare-draft')).toBeNull());
      expect((find('marketing-os-editor-chapter.summary')?.querySelector('textarea') as HTMLTextAreaElement).value).toBe('A better summary');
    });
  });

  it.each(['html', 'pdf'])('downloads the approved %s even when a private draft exists', async (format) => {
    const file = new Blob(['edition']);
    marketingOs.downloadBrandBook.mockReturnValue(of(file));
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:edition');
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    await show(book({ privateDraft: mine }));
    await press('marketing-os-brand-more');
    expect(document.body.textContent).not.toMatch(/Download Markdown|Live Bot Org Context/);
    await press('marketing-os-brand-' + format);
    expect(marketingOs.downloadBrandBook).toHaveBeenCalledWith('now', format);
    expect(create).toHaveBeenCalledWith(file);
    expect((click.mock.instances[0] as HTMLAnchorElement).download).toBe('example-brand-book.' + format);
  });

  it('reports failed exports without downloading an error response', async () => {
    marketingOs.downloadBrandBook.mockReturnValue(throwError(() => new Error('stale')));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click');
    await show(book());
    await press('marketing-os-brand-pdf');
    expect(document.body.textContent).toContain('Refresh the book');
    expect(click).not.toHaveBeenCalled();
  });

  it('keeps a surviving control and its edits when a middle row is removed', async () => {
    await show(book());
    await press('marketing-os-brand-edit');
    await press('marketing-os-editor-add-colors');
    await press('marketing-os-editor-add-colors');
    const last = find('marketing-os-editor-colors.2.name')?.querySelector('input');
    expect(last).toBeTruthy();
    await type('marketing-os-editor-colors.2.name', 'Blue');
    find('marketing-os-editor-colors')?.querySelectorAll<HTMLElement>('[role="group"]')[1].querySelector('button')?.click();
    await fixture.whenStable();
    expect(find('marketing-os-editor-colors.1.name')?.querySelector('input')).toBe(last);
    expect(last?.value).toBe('Blue');
  });
});
