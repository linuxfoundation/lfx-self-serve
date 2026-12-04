// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import type { Committee } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { LensService } from '@services/lens.service';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GroupComposerComponent } from './group-composer.component';
import { GroupComposerService } from './group-composer.service';

describe('GroupComposerComponent', () => {
  let fixture: ComponentFixture<GroupComposerComponent>;
  let composer: GroupComposerService;
  let getCommittees: ReturnType<typeof vi.fn>;
  let clearContextLens: ReturnType<typeof vi.fn>;

  const committees = [
    { uid: 'tsc', name: 'TSC' },
    { uid: 'sub', name: 'Sub', parent_uid: 'tsc' },
  ] as Committee[];

  const flush = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const button = (testId: string): HTMLButtonElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"] button`);
  const fromDocument = (testId: string): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>(`[data-testid="${testId}"] button`);
  const pickType = async (value: string): Promise<void> => {
    query(`group-composer-type-${value}`)?.querySelector<HTMLInputElement>('input')?.click();
    await flush();
  };

  const goToBasicInfo = async (): Promise<void> => {
    await pickType('Board');
    button('group-composer-next')?.click();
    await flush();
  };
  const field = (testId: string): HTMLInputElement => query(testId)?.querySelector('input, textarea') as HTMLInputElement;
  const fieldError = (testId: string): string => query(testId)?.querySelector('[data-testid$="-error"]')?.textContent?.trim() ?? '';

  beforeEach(async () => {
    getCommittees = vi.fn(() => of(committees));
    clearContextLens = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        { provide: CommitteeService, useValue: { getCommitteesByProjectOrThrow: getCommittees } },
        { provide: LensService, useValue: { clearContextLens } },
      ],
    });
    composer = TestBed.inject(GroupComposerService);
    composer.open({ uid: 'project-1', name: 'Acme', slug: 'acme' });
    fixture = TestBed.createComponent(GroupComposerComponent);
    await flush();
  });

  it('lists every group type and filters them by search', async () => {
    expect(query('group-composer-type-list')?.querySelectorAll('lfx-ui-choicebox').length).toBe(21);

    const search = query('group-composer-type-search')?.querySelector('input') as HTMLInputElement;
    search.value = 'cve';
    search.dispatchEvent(new Event('input'));
    await flush();

    expect(query('group-composer-type-list')?.querySelectorAll('lfx-ui-choicebox').length).toBe(1);
    expect(query('group-composer-type-Product Security')).not.toBeNull();
  });

  it('locks Next and the later steps until a type is picked', async () => {
    expect(button('group-composer-next')?.disabled).toBe(true);
    expect(query('group-composer-rail-basic')?.getAttribute('aria-disabled')).toBe('true');

    await pickType('Board');

    expect(button('group-composer-next')?.disabled).toBe(false);
    expect(query('group-composer-rail-basic')?.getAttribute('aria-disabled')).toBeNull();
    expect(query('group-composer-preview-type')?.textContent?.trim()).toBe('Board');
  });

  it('offers only top-level groups as parents and shows the parent row once Basic information is reached', async () => {
    await pickType('Board');
    button('group-composer-next')?.click();
    await flush();

    expect(query('group-composer-basic-step')).not.toBeNull();
    expect(query('group-composer-preview-parent')?.textContent?.trim()).toBe('Top-level group');
    expect(fixture.componentInstance['parentOptions']().map((option) => option.value)).toEqual([null, 'tsc']);
    expect(button('group-composer-next')?.disabled).toBe(true);
  });

  it('shows each field error when that field is left, even after another field was touched', async () => {
    await goToBasicInfo();
    field('group-composer-description').dispatchEvent(new Event('blur'));
    await flush();
    field('group-composer-name').dispatchEvent(new Event('blur'));
    await flush();

    expect(fieldError('group-composer-name')).toBe('Group name is required');

    field('group-composer-website').value = 'not a url';
    field('group-composer-website').dispatchEvent(new Event('input'));
    field('group-composer-website').dispatchEvent(new Event('blur'));
    await flush();

    expect(fieldError('group-composer-website')).toBe('Please enter a valid URL');
  });

  it('accepts a pasted website with surrounding spaces and stores it trimmed', async () => {
    await goToBasicInfo();
    field('group-composer-name').value = 'Docs WG';
    field('group-composer-name').dispatchEvent(new Event('input'));
    const website = field('group-composer-website');
    website.value = '  https://example.org  ';
    website.dispatchEvent(new Event('input'));
    website.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    website.dispatchEvent(new Event('blur'));
    await flush();

    expect(fieldError('group-composer-website')).toBe('');
    expect(button('group-composer-next')?.disabled).toBe(false);
    expect(fixture.componentInstance['form'].controls.website.value).toBe('https://example.org');
  });

  it('shows a load error on the parent group and retries without losing the form', async () => {
    getCommittees.mockReturnValueOnce(throwError(() => new Error('offline')));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    composer.close();
    composer.open({ uid: 'project-2', name: 'Beta', slug: 'beta' });
    await goToBasicInfo();
    field('group-composer-name').value = 'Docs WG';
    field('group-composer-name').dispatchEvent(new Event('input'));
    await flush();

    expect(fieldError('group-composer-parent')).toBe('Couldn’t load this project’s groups.');

    button('group-composer-parent-retry')?.click();
    await flush();

    expect(query('group-composer-parent-retry')).toBeNull();
    expect(fixture.componentInstance['parentOptions']().map((option) => option.value)).toEqual([null, 'tsc']);
    expect(field('group-composer-name').value).toBe('Docs WG');
  });

  it('ends the picker lens override when it closes', async () => {
    button('group-composer-cancel')?.click();
    await flush();

    expect(clearContextLens).toHaveBeenCalled();
  });

  it('closes without asking when nothing was entered', async () => {
    button('group-composer-cancel')?.click();
    await flush();

    expect(composer.isOpen()).toBe(false);
  });

  it('asks before discarding entered work', async () => {
    await pickType('Board');
    button('group-composer-close')?.click();
    await flush();

    expect(composer.isOpen()).toBe(true);
    fromDocument('group-composer-discard-confirm')?.click();
    await flush();

    expect(composer.isOpen()).toBe(false);
  });
});
