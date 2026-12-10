// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { GroupsIOMailingList } from '@lfx-one/shared/interfaces';
import { MailingListService } from '@services/mailing-list.service';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FormationMailingListCardComponent } from './formation-mailing-list-card.component';

const list = (uid: string, overrides: Partial<GroupsIOMailingList> = {}): GroupsIOMailingList =>
  ({ uid, group_name: `list-${uid}`, title: `List ${uid}`, domain: 'lists.example.test', subscriber_count: 3, ...overrides }) as GroupsIOMailingList;

describe('FormationMailingListCardComponent', () => {
  let fixture: ComponentFixture<FormationMailingListCardComponent>;
  const getMailingListsByProject = vi.fn();

  const render = async (): Promise<void> => {
    await TestBed.configureTestingModule({
      imports: [FormationMailingListCardComponent],
      providers: [provideRouter([]), { provide: MailingListService, useValue: { getMailingListsByProject } }],
    }).compileComponents();
    fixture = TestBed.createComponent(FormationMailingListCardComponent);
    fixture.componentRef.setInput('projectUid', 'project-uid');
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
  };
  const q = (id: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${id}"]`);

  beforeEach(() => {
    TestBed.resetTestingModule();
    getMailingListsByProject.mockReset();
  });

  it('lists each mailing list with its address, subscriber count and a link, from one read', async () => {
    getMailingListsByProject.mockReturnValue(of([list('a', { subscriber_count: 1 }), list('b', { subscriber_count: 42 })]));

    await render();

    expect(getMailingListsByProject).toHaveBeenCalledTimes(1);
    expect(getMailingListsByProject).toHaveBeenCalledWith('project-uid');
    expect(q('formation-mailing-list-address-a')?.textContent).toContain('list-a@lists.example.test');
    expect(q('formation-mailing-list-subscribers-a')?.textContent).toContain('1 subscriber');
    expect(q('formation-mailing-list-subscribers-a')?.textContent).not.toContain('subscribers');
    expect(q('formation-mailing-list-subscribers-b')?.textContent).toContain('42 subscribers');
    expect(q('formation-mailing-list-open-a')?.getAttribute('href')).toBe('/mailing-lists/a');
    expect(q('formation-mailing-list-card')?.textContent).toContain('Mailing lists');
  });

  it('shows the group name alone, never a guessed domain, when the domain is unknown', async () => {
    getMailingListsByProject.mockReturnValue(of([list('a', { domain: undefined })]));

    await render();

    expect(q('formation-mailing-list-address-a')?.textContent?.trim()).toBe('list-a');
  });

  it('shows the empty state with no call to action', async () => {
    getMailingListsByProject.mockReturnValue(of([]));

    await render();

    expect(q('formation-mailing-list-empty')?.textContent).toContain('No mailing list yet');
    expect(fixture.nativeElement.querySelectorAll('a, button')).toHaveLength(0);
  });

  it('shows an error with Retry, and Retry re-reads', async () => {
    getMailingListsByProject.mockReturnValueOnce(throwError(() => new Error('boom'))).mockReturnValue(of([list('a')]));

    await render();

    expect(q('formation-mailing-list-error')).not.toBeNull();
    expect(q('formation-mailing-list-empty')).toBeNull();

    q('formation-mailing-list-retry')?.click();
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }

    expect(q('formation-mailing-list-error')).toBeNull();
    expect(q('formation-mailing-list-a')).not.toBeNull();
    expect(getMailingListsByProject).toHaveBeenCalledTimes(2);
  });

  it('does not show messages-this-week, which no existing read provides', async () => {
    getMailingListsByProject.mockReturnValue(of([list('a')]));

    await render();

    expect((fixture.nativeElement.textContent as string).toLowerCase()).not.toContain('messages');
  });
});
