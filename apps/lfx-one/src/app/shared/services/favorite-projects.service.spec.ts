// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient } from '@angular/common/http';
import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FAVORITE_PROJECTS_MAX_VALUES } from '@lfx-one/shared/constants';
import { PreferenceReadResponse, User } from '@lfx-one/shared/interfaces';
import { UserService } from '@services/user.service';
import { MessageService } from 'primeng/api';
import { NEVER, Subject, asapScheduler, map, observeOn, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { FavoriteProjectsService } from './favorite-projects.service';

describe('FavoriteProjectsService', () => {
  const user = { sub: 'u1' } as User;

  let service: FavoriteProjectsService;
  let navigationService: {
    getFavoriteProjectsPreference: Mock;
    upsertFavoriteProjectsPreference: Mock;
    deleteFavoriteProjectsPreference: Mock;
  };
  let userService: { user: ReturnType<typeof signal<User | null>>; impersonating: ReturnType<typeof signal<boolean>> };
  let messageService: { add: Mock };

  beforeEach(() => {
    // The service now owns its own HTTP transport (GH-3453, to avoid a circular dependency with
    // NavigationService) — `navigationService` here just names the three transport calls so the
    // test bodies below (unchanged from before the move) can still stub/assert on them by name.
    navigationService = {
      getFavoriteProjectsPreference: vi.fn().mockReturnValue(of(null)),
      upsertFavoriteProjectsPreference: vi.fn().mockReturnValue(of(undefined)),
      deleteFavoriteProjectsPreference: vi.fn().mockReturnValue(of(undefined)),
    };
    userService = { user: signal<User | null>(null), impersonating: signal(false) };
    messageService = { add: vi.fn() };

    const asPreferenceResponse = (value: string | null = null): PreferenceReadResponse => ({ name: 'favorite-projects', value });
    const httpClient = {
      get: vi.fn(() => navigationService.getFavoriteProjectsPreference().pipe(map(asPreferenceResponse))),
      put: vi.fn((_url: string, body: { value: string }) =>
        navigationService.upsertFavoriteProjectsPreference(body.value).pipe(map(() => asPreferenceResponse()))
      ),
      delete: vi.fn(() => navigationService.deleteFavoriteProjectsPreference().pipe(map(() => asPreferenceResponse()))),
    };

    TestBed.configureTestingModule({
      providers: [
        FavoriteProjectsService,
        { provide: HttpClient, useValue: httpClient },
        { provide: UserService, useValue: userService },
        { provide: MessageService, useValue: messageService },
      ],
    });

    service = TestBed.inject(FavoriteProjectsService);
  });

  // Context tracking (toObservable) fires on tick; the promise-backed transport settles on the macrotask flush.
  async function flush(): Promise<void> {
    TestBed.inject(ApplicationRef).tick();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  it('loads the favorited uids under the preference name once a user is set', async () => {
    navigationService.getFavoriteProjectsPreference.mockReturnValue(of('["p1","p2"]'));

    userService.user.set(user);
    await flush();

    expect(navigationService.getFavoriteProjectsPreference).toHaveBeenCalled();
    expect([...service.state().data]).toEqual(['p1', 'p2']);
  });

  it('toggles a favorite on optimistically and persists it', async () => {
    userService.user.set(user);
    await flush();

    service.toggleFavorite('p1');
    // Optimistic: the star flips before the write round-trips.
    expect(service.state().data.has('p1')).toBe(true);

    await flush();
    expect(navigationService.upsertFavoriteProjectsPreference).toHaveBeenCalledWith('["p1"]');
  });

  it('deletes the preference row when the last favorite is removed', async () => {
    navigationService.getFavoriteProjectsPreference.mockReturnValue(of('["p1"]'));
    userService.user.set(user);
    await flush();

    service.toggleFavorite('p1');
    await flush();

    expect(service.state().data.has('p1')).toBe(false);
    expect(navigationService.deleteFavoriteProjectsPreference).toHaveBeenCalled();
    expect(navigationService.upsertFavoriteProjectsPreference).not.toHaveBeenCalled();
  });

  it('upserts the remaining ids when one of several favorites is removed', async () => {
    navigationService.getFavoriteProjectsPreference.mockReturnValue(of('["p1","p2"]'));
    userService.user.set(user);
    await flush();

    service.toggleFavorite('p1');
    await flush();

    expect(navigationService.upsertFavoriteProjectsPreference).toHaveBeenCalledWith('["p2"]');
    expect(navigationService.deleteFavoriteProjectsPreference).not.toHaveBeenCalled();
  });

  it('rolls back and toasts the error when the write fails', async () => {
    // The store reconciles a failed write with a re-GET — both must fail for onError to fire.
    navigationService.upsertFavoriteProjectsPreference.mockReturnValue(throwError(() => new Error('write lost')).pipe(observeOn(asapScheduler)));
    userService.user.set(user);
    await flush();
    navigationService.getFavoriteProjectsPreference.mockReturnValue(throwError(() => new Error('read lost')));

    service.toggleFavorite('p1');
    expect(service.state().data.has('p1')).toBe(true);
    await flush();

    expect(service.state().data.has('p1')).toBe(false);
    expect(messageService.add).toHaveBeenCalledWith({
      severity: 'error',
      summary: 'Failed to save favorite',
      detail: 'Could not save the favorite. Please try again.',
    });
  });

  it('rolls back and toasts the error when the delete fails', async () => {
    navigationService.getFavoriteProjectsPreference.mockReturnValue(of('["p1"]'));
    userService.user.set(user);
    await flush();

    navigationService.deleteFavoriteProjectsPreference.mockReturnValue(throwError(() => new Error('delete lost')));
    service.toggleFavorite('p1');
    await flush();

    expect(service.state().data.has('p1')).toBe(true);
    expect(messageService.add).toHaveBeenCalledWith({
      severity: 'error',
      summary: 'Failed to remove favorite',
      detail: 'Could not remove the favorite. Please try again.',
    });
  });

  it('ignores toggles while the initial load is in flight', async () => {
    navigationService.getFavoriteProjectsPreference.mockReturnValue(NEVER);
    userService.user.set(user);
    // Pipeline entered, load pending — loading is true.
    TestBed.inject(ApplicationRef).tick();
    expect(service.state().loading).toBe(true);

    service.toggleFavorite('p1');
    await flush();

    expect(navigationService.upsertFavoriteProjectsPreference).not.toHaveBeenCalled();
    expect(service.state().data.size).toBe(0);
  });

  it('warns and skips the write at the favorites cap', async () => {
    const full = Array.from({ length: FAVORITE_PROJECTS_MAX_VALUES }, (_, i) => `p${i}`);
    navigationService.getFavoriteProjectsPreference.mockReturnValue(of(JSON.stringify(full)));
    userService.user.set(user);
    await flush();

    service.toggleFavorite('new-project');
    await flush();

    expect(messageService.add).toHaveBeenCalledWith({
      severity: 'warn',
      summary: 'Favorites limit reached',
      detail: `You can favorite up to ${FAVORITE_PROJECTS_MAX_VALUES} foundations/projects.`,
    });
    expect(navigationService.upsertFavoriteProjectsPreference).not.toHaveBeenCalled();
    expect(service.state().data.has('new-project')).toBe(false);
  });

  it('ignores toggles while impersonating, without writing or toasting', async () => {
    navigationService.getFavoriteProjectsPreference.mockReturnValue(of('["p1"]'));
    userService.impersonating.set(true);
    userService.user.set(user);
    await flush();

    expect(service.favoritesAvailable()).toBe(false);

    service.toggleFavorite('p1');
    service.toggleFavorite('p2');
    await flush();

    expect(navigationService.upsertFavoriteProjectsPreference).not.toHaveBeenCalled();
    expect(navigationService.deleteFavoriteProjectsPreference).not.toHaveBeenCalled();
    expect(messageService.add).not.toHaveBeenCalled();
    expect([...service.state().data]).toEqual(['p1']);
  });

  it('no-ops a toggle before any user is signed in', async () => {
    service.toggleFavorite('p1');
    await flush();

    expect(navigationService.upsertFavoriteProjectsPreference).not.toHaveBeenCalled();
    expect(messageService.add).not.toHaveBeenCalled();
  });

  it('clears favorites when the user signs out', async () => {
    navigationService.getFavoriteProjectsPreference.mockReturnValue(of('["p1"]'));
    userService.user.set(user);
    await flush();
    expect(service.state().data.has('p1')).toBe(true);

    userService.user.set(null);
    await flush();

    expect(service.state().data.size).toBe(0);
  });

  // NavigationService waits on `settled` so its first browse request carries the favorited uids (#6981).
  describe('settled (#6981)', () => {
    it('is false before the user context has been applied, even though the store is not loading', () => {
      expect(service.state().loading).toBe(false);
      expect(service.settled()).toBe(false);
    });

    it('is true once a signed-out (null) user has been applied', async () => {
      await flush();

      expect(service.settled()).toBe(true);
      expect(navigationService.getFavoriteProjectsPreference).not.toHaveBeenCalled();
    });

    it('is false while the preference GET is in flight and true once it succeeds', async () => {
      const response$ = new Subject<string | null>();
      navigationService.getFavoriteProjectsPreference.mockReturnValue(response$);
      userService.user.set(user);
      TestBed.inject(ApplicationRef).tick();

      expect(service.settled()).toBe(false);

      response$.next('["p1"]');
      response$.complete();
      await flush();

      expect(service.settled()).toBe(true);
      expect([...service.state().data]).toEqual(['p1']);
    });

    it('is true after the preference GET fails, so a waiting reader is never blocked', async () => {
      navigationService.getFavoriteProjectsPreference.mockReturnValue(throwError(() => new Error('read lost')));
      userService.user.set(user);
      await flush();

      expect(service.settled()).toBe(true);
      expect(service.state().data.size).toBe(0);
    });
  });
});
