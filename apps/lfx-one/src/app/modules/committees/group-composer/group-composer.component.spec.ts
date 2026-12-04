// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import type { Committee } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GroupComposerComponent } from './group-composer.component';
import { GroupComposerService } from './group-composer.service';

describe('GroupComposerComponent', () => {
  let fixture: ComponentFixture<GroupComposerComponent>;
  let composer: GroupComposerService;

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

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideNoopAnimations(), { provide: CommitteeService, useValue: { getCommitteesByProject: vi.fn(() => of(committees)) } }],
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

  it('shows the name and website errors once the fields are left invalid', async () => {
    await pickType('Board');
    button('group-composer-next')?.click();
    await flush();

    const name = query('group-composer-name')?.querySelector('input') as HTMLInputElement;
    name.dispatchEvent(new Event('blur'));
    const website = query('group-composer-website')?.querySelector('input') as HTMLInputElement;
    website.value = 'not a url';
    website.dispatchEvent(new Event('input'));
    website.dispatchEvent(new Event('blur'));
    await flush();

    expect(query('group-composer-name')?.querySelector('[data-testid="ui-input-error"]')?.textContent?.trim()).toBe('Group name is required');
    expect(query('group-composer-website')?.querySelector('[data-testid="ui-input-error"]')?.textContent?.trim()).toBe('Please enter a valid URL');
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
