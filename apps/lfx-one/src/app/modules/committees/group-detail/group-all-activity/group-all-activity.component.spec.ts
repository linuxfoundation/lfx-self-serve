// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivityEvent, Committee, PaginatedResponse } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { Observable, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GroupAllActivityComponent } from './group-all-activity.component';

const COMMITTEE = { uid: 'c-1', enable_voting: true, calendar: { public: false } } as Committee;

const doc = (uid: string): ActivityEvent => ({
  type: 'document_uploaded',
  occurred_at: '2026-12-01T10:00:00Z',
  committee_uid: 'c-1',
  payload: { document_uid: uid, name: `Doc ${uid}`, document_type: 'file' },
});
const vote = (uid: string): ActivityEvent => ({
  type: 'vote_opened',
  occurred_at: '2026-12-01T10:00:00Z',
  committee_uid: 'c-1',
  payload: { vote_uid: uid, name: `Vote ${uid}`, status: 'active' },
});

describe('GroupAllActivityComponent', () => {
  let getPage: ReturnType<typeof vi.fn<(uid: string, size: number, token?: string) => Observable<PaginatedResponse<ActivityEvent>>>>;
  let observerCallback: IntersectionObserverCallback | null;

  const render = async (visitor = false): Promise<ComponentFixture<GroupAllActivityComponent>> => {
    const fixture = TestBed.createComponent(GroupAllActivityComponent);
    fixture.componentRef.setInput('committee', COMMITTEE);
    fixture.componentRef.setInput('visitor', visitor);
    await fixture.whenStable();
    return fixture;
  };
  const intersect = async (fixture: ComponentFixture<GroupAllActivityComponent>): Promise<void> => {
    observerCallback?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    await fixture.whenStable();
  };
  const query = (fixture: ComponentFixture<GroupAllActivityComponent>, testId: string): HTMLElement | null =>
    fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const rowCount = (fixture: ComponentFixture<GroupAllActivityComponent>): number =>
    fixture.nativeElement.querySelectorAll('[data-testid^="group-activity-item-"]').length;

  beforeEach(() => {
    observerCallback = null;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        public observe = vi.fn();
        public disconnect = vi.fn();
        public constructor(callback: IntersectionObserverCallback) {
          observerCallback = callback;
        }
      }
    );
    getPage = vi.fn();
    TestBed.configureTestingModule({
      imports: [GroupAllActivityComponent],
      providers: [{ provide: CommitteeService, useValue: { getCommitteeActivityPage: getPage } }],
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('loads 20 at a time as the end of the list scrolls into view, then says how many loaded', async () => {
    getPage.mockReturnValueOnce(of({ data: [doc('a'), doc('b')], page_token: 't1' })).mockReturnValueOnce(of({ data: [doc('c')] }));
    const fixture = await render();

    await intersect(fixture);
    expect(getPage).toHaveBeenLastCalledWith('c-1', 20, undefined);
    expect(rowCount(fixture)).toBe(2);

    await intersect(fixture);
    expect(getPage).toHaveBeenLastCalledWith('c-1', 20, 't1');
    expect(rowCount(fixture)).toBe(3);
    expect(query(fixture, 'group-all-activity-end')?.textContent).toContain('All 3 activities loaded');
  });

  it('skips a page a visitor can see nothing on', async () => {
    getPage.mockReturnValueOnce(of({ data: [vote('v1')], page_token: 't1' })).mockReturnValueOnce(of({ data: [doc('a')] }));
    const fixture = await render(true);

    await intersect(fixture);
    expect(getPage).toHaveBeenCalledTimes(2);
    expect(rowCount(fixture)).toBe(1);
  });

  it('offers a retry after a failed page', async () => {
    getPage.mockReturnValueOnce(throwError(() => new Error('boom'))).mockReturnValueOnce(of({ data: [doc('a')] }));
    const fixture = await render();

    await intersect(fixture);
    expect(query(fixture, 'group-all-activity-error')).not.toBeNull();

    query(fixture, 'group-all-activity-retry')?.querySelector('button')?.click();
    await fixture.whenStable();
    await intersect(fixture);
    expect(rowCount(fixture)).toBe(1);
  });
});
