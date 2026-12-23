// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { MEETINGS_HOME_JOIN_SHARE_MS, NO_MEETING_JOIN_LINK } from '@lfx-one/shared/constants';
import { Meeting, MeetingHomeRow, MeetingJoinLink, MeetingJoinURL } from '@lfx-one/shared/interfaces';
import { buildJoinUrlWithParams, canJoinMeeting, hasMeetingHomeRowEnded, isHostKeyVisible } from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { catchError, map, Observable, of, shareReplay, startWith, switchMap, throwError } from 'rxjs';

/** Join flow of the meetings home page, shared by the Next meeting card and the list rows. */
@Injectable({ providedIn: 'root' })
export class MeetingsHomeJoinService {
  private readonly router = inject(Router);
  private readonly userService = inject(UserService);
  private readonly meetingService = inject(MeetingService);
  /** Join link and host-key requests by key, kept briefly so the Next card and its list row share one. */
  private readonly shared = new Map<string, { expiresAt: number; response: Observable<unknown> }>();

  /** The date is inside its join window, and is not a restricted meeting the viewer is not invited to; re-checked as `now` ticks. */
  public joinable(row: Signal<MeetingHomeRow | null>, now: Signal<Date>): Signal<boolean> {
    return computed(() => {
      now();
      const current = row();
      if (!current || (current.meeting.restricted && !current.meeting.invited)) return false;
      return canJoinMeeting(current.meeting, { occurrence_id: current.occurrenceId ?? '', start_time: current.startTime, duration: current.durationMinutes });
    });
  }

  /** Join link built for the real viewer while impersonating; null until joinable or when unavailable. Call it in an injection context. */
  public joinUrl(row: Signal<MeetingHomeRow | null>, joinable: Signal<boolean>): Signal<string | null> {
    const link = this.joinLink(row, joinable);
    return computed(() => link().url);
  }

  /** Like `joinUrl`, with the reason a request failed. Call it in an injection context. */
  public joinLink(row: Signal<MeetingHomeRow | null>, joinable: Signal<boolean>): Signal<MeetingJoinLink> {
    const request = computed(
      () => {
        const meeting = row()?.meeting;
        if (!meeting || !joinable() || !this.userService.authenticated()) return null;
        // Null while impersonating without a known operator: say so rather than load forever.
        const identity = this.userService.meetingJoinIdentity();
        return { id: meeting.id, password: meeting.password, user: identity?.email ? identity : null };
      },
      { equal: (a, b) => a?.id === b?.id && a?.password === b?.password && a?.user?.email === b?.user?.email && a?.user?.name === b?.user?.name }
    );
    return toSignal(
      toObservable(request).pipe(
        switchMap((target) => {
          if (!target) return of(NO_MEETING_JOIN_LINK);
          const user = target.user;
          if (!user) return of({ ...NO_MEETING_JOIN_LINK, error: 'No email to join with' });
          const key = `join\0${target.id}\0${target.password ?? ''}\0${user.email}`;
          return this.share<MeetingJoinURL>(key, () => this.meetingService.getPublicMeetingJoinUrl(target.id, target.password, { email: user.email })).pipe(
            map(
              (response): MeetingJoinLink =>
                response.link
                  ? { ...NO_MEETING_JOIN_LINK, url: buildJoinUrlWithParams(response.link, user) }
                  : { ...NO_MEETING_JOIN_LINK, error: 'Join link unavailable' }
            ),
            catchError((error: HttpErrorResponse) =>
              of({ url: null, error: error?.error?.error || 'Failed to load the join link', code: error?.error?.code ?? null })
            ),
            // Never offer the previous meeting's link while this one loads.
            startWith(NO_MEETING_JOIN_LINK)
          );
        })
      ),
      { initialValue: NO_MEETING_JOIN_LINK }
    );
  }

  /** The viewer's host key, for organizers and meeting hosts, while the date is joinable and not over, read fresh as it can rotate; null otherwise. Call it in an injection context. */
  public hostKey(row: Signal<MeetingHomeRow | null>, joinable: Signal<boolean>, now: Signal<Date>): Signal<string | null> {
    const id = computed(() => {
      const current = row();
      // Join stays open after the scheduled end; the host key does not.
      // shortcut: any signed-in viewer fetches the detail. revisit: when the feed marks the viewer a meeting host.
      return current && this.userService.authenticated() && joinable() && !hasMeetingHomeRowEnded(current, now()) ? current.meeting.id : null;
    });
    return toSignal(
      toObservable(id).pipe(
        switchMap((meetingId) => {
          if (!meetingId) return of(null);
          const key = `detail\0${this.userService.meetingFeedIdentity()}\0${meetingId}`;
          return this.share<Meeting>(key, () => this.meetingService.getMeetingDetail(meetingId, { skipCache: true })).pipe(
            // The feed can't tell a meeting host from a guest, so the fresh detail decides who gets the key.
            map((detail) => (isHostKeyVisible(detail) ? (detail.host_key ?? null) : null)),
            catchError((error: unknown) => {
              console.error('Failed to load the meeting host key:', meetingId, error);
              return of(null);
            }),
            // Never offer the previous meeting's key while this one loads.
            startWith(null)
          );
        })
      ),
      { initialValue: null }
    );
  }

  /** Opens the join link, or the meeting page's join flow when there is none. */
  public join(meeting: Meeting, url: string | null): void {
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    void this.router.navigate(['/meetings', meeting.id], { queryParams: meeting.password ? { password: meeting.password } : {} });
  }

  /** One request per key for {@link MEETINGS_HOME_JOIN_SHARE_MS}; a failed one is dropped so the next caller asks again. */
  private share<T>(key: string, load: () => Observable<T>): Observable<T> {
    const now = Date.now();
    for (const [cachedKey, entry] of this.shared) if (entry.expiresAt <= now) this.shared.delete(cachedKey);
    const cached = this.shared.get(key);
    if (cached) return cached.response as Observable<T>;
    const response = load().pipe(
      catchError((error: unknown) => {
        this.shared.delete(key);
        return throwError(() => error);
      }),
      shareReplay({ bufferSize: 1, refCount: false })
    );
    this.shared.set(key, { expiresAt: now + MEETINGS_HOME_JOIN_SHARE_MS, response });
    return response;
  }
}
