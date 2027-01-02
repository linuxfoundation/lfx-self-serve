// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ApplicationInitStatus, REQUEST_CONTEXT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Event, NavigationCancel, NavigationCancellationCode, NavigationEnd, NavigationStart, provideRouter, RoutesRecognized } from '@angular/router';
import { datadogRum } from '@datadog/browser-rum';
import { TranscendService } from '@services/transcend.service';
import { Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { gateReplayRecording, provideDataDogRum, redactRumEvent, shouldRecordReplay } from './datadog-rum.provider';
import { DEFAULT_RUNTIME_CONFIG, provideRuntimeConfig } from './runtime-config.provider';

const ORIGIN = 'https://app.example.org';
const SECRET = 'SUPER_SECRET';

describe('shouldRecordReplay', () => {
  it('refuses a URL carrying any credential RUM redacts, and allows a clean one', () => {
    expect(shouldRecordReplay(`${ORIGIN}/meetings/m-1?password=${SECRET}`, ORIGIN)).toBe(false);
    expect(shouldRecordReplay(`/meetings/m-1?passcode=${SECRET}`, ORIGIN)).toBe(false);
    expect(shouldRecordReplay(`${ORIGIN}/invite?token=${SECRET}`, ORIGIN)).toBe(false);
    expect(shouldRecordReplay(`${ORIGIN}/meetings/m-1?tab=a`, ORIGIN)).toBe(true);
    expect(shouldRecordReplay('/meetings/m-1', ORIGIN)).toBe(true);
  });

  it('refuses a credential in the second value of a repeated param', () => {
    expect(shouldRecordReplay(`${ORIGIN}/login?returnTo=%2Fhome&returnTo=${encodeURIComponent(`/invite?token=${SECRET}`)}`, ORIGIN)).toBe(false);
    expect(shouldRecordReplay(`${ORIGIN}/meetings/m-1?password=redacted&password=${SECRET}`, ORIGIN)).toBe(false);
  });

  it('refuses a credential whose value already reads as the redaction marker', () => {
    expect(shouldRecordReplay(`${ORIGIN}/meetings/m-1?password=redacted`, ORIGIN)).toBe(false);
    expect(shouldRecordReplay('/meetings/m-1?passcode=REDACTED', ORIGIN)).toBe(false);
    expect(shouldRecordReplay(`${ORIGIN}/invite?token=redacted`, ORIGIN)).toBe(false);
    expect(shouldRecordReplay(`${ORIGIN}/login?returnTo=${encodeURIComponent('/meetings/m-1?password=redacted')}`, ORIGIN)).toBe(false);
    expect(shouldRecordReplay(`${ORIGIN}/meetings/m-1?password=%72edacted`, ORIGIN)).toBe(false);
  });

  it('records a clean URL that merely mentions the redaction marker outside a credential', () => {
    expect(shouldRecordReplay(`${ORIGIN}/search?q=redacted`, ORIGIN)).toBe(true);
    expect(shouldRecordReplay('/documents/REDACTED-notes', ORIGIN)).toBe(true);
    expect(shouldRecordReplay(`${ORIGIN}/meetings/m-1?token=redacted`, ORIGIN)).toBe(true);
  });
});

/**
 * Drives `gateReplayRecording` with a fake router stream, popstate stream and replay controller.
 * `href` stands in for the address bar; each test moves it the way the browser or router would.
 */
describe('shouldRecordReplay with a fragment (#4363)', () => {
  it('refuses a URL that carries a fragment so replay never records a vote link token', () => {
    expect(shouldRecordReplay(`${ORIGIN}/votes/v-1#vote_token=synthetic`, ORIGIN)).toBe(false);
    expect(shouldRecordReplay(`${ORIGIN}/votes/v-1`, ORIGIN)).toBe(true);
  });
});

describe('gateReplayRecording', () => {
  const setup = (initialHref: string) => {
    const routerEvents = new Subject<Event>();
    const popState = new Subject<void>();
    const replay = { startSessionReplayRecording: vi.fn(), stopSessionReplayRecording: vi.fn() };
    const state = { href: initialHref };
    const subscription = gateReplayRecording(routerEvents, popState, ORIGIN, replay, () => state.href);
    return { routerEvents, popState, replay, state, subscription };
  };
  const clean = `${ORIGIN}/meetings/m-1`;
  const credentialed = `${ORIGIN}/meetings/m-1?password=${SECRET}`;

  it('starts recording on a clean landing URL and not on a credentialed one', () => {
    expect(setup(clean).replay.startSessionReplayRecording).toHaveBeenCalledTimes(1);

    const { replay } = setup(credentialed);
    expect(replay.startSessionReplayRecording).not.toHaveBeenCalled();
    expect(replay.stopSessionReplayRecording).toHaveBeenCalledTimes(1);
  });

  it('stops on NavigationStart to a credentialed URL, before the address bar changes', () => {
    const { routerEvents, replay } = setup(clean);
    replay.startSessionReplayRecording.mockClear();

    routerEvents.next(new NavigationStart(1, `/meetings/m-1?password=${SECRET}`));

    expect(replay.stopSessionReplayRecording).toHaveBeenCalledTimes(1);
    expect(replay.startSessionReplayRecording).not.toHaveBeenCalled();
  });

  it('stops when a clean URL redirects to a credentialed one', () => {
    const { routerEvents, replay } = setup(clean);

    routerEvents.next(new NavigationStart(1, '/meetings/m-1/join'));
    expect(replay.stopSessionReplayRecording).not.toHaveBeenCalled();

    routerEvents.next(new RoutesRecognized(1, '/meetings/m-1/join', `/meetings/m-1?password=${SECRET}`, {} as never));
    expect(replay.stopSessionReplayRecording).toHaveBeenCalledTimes(1);
  });

  it('follows the URL actually shown once a navigation ends or is cancelled', () => {
    const { routerEvents, replay, state } = setup(credentialed);
    replay.stopSessionReplayRecording.mockClear();

    state.href = clean;
    routerEvents.next(new NavigationEnd(1, '/meetings/m-1', '/meetings/m-1'));
    expect(replay.startSessionReplayRecording).toHaveBeenCalledTimes(1);

    routerEvents.next(new NavigationStart(2, `/meetings/m-1?password=${SECRET}`));
    routerEvents.next(new NavigationCancel(2, `/meetings/m-1?password=${SECRET}`, 'guard', NavigationCancellationCode.GuardRejected));
    expect(replay.startSessionReplayRecording).toHaveBeenCalledTimes(2);
  });

  it('stops on a history traversal that lands on a credentialed URL', () => {
    const { popState, replay, state } = setup(clean);

    state.href = `${ORIGIN}/invite?token=${SECRET}`;
    popState.next();

    expect(replay.stopSessionReplayRecording).toHaveBeenCalledTimes(1);
  });

  it('does not start on a history traversal; only a settled navigation restarts recording', () => {
    const { popState, replay, state } = setup(credentialed);
    replay.stopSessionReplayRecording.mockClear();

    state.href = clean;
    popState.next();

    expect(replay.startSessionReplayRecording).not.toHaveBeenCalled();
    expect(replay.stopSessionReplayRecording).not.toHaveBeenCalled();
  });

  it('stops reacting once unsubscribed', () => {
    const { routerEvents, popState, replay, state, subscription } = setup(clean);
    replay.startSessionReplayRecording.mockClear();

    subscription.unsubscribe();
    state.href = credentialed;
    popState.next();
    routerEvents.next(new NavigationStart(1, `/meetings/m-1?password=${SECRET}`));

    expect(replay.stopSessionReplayRecording).not.toHaveBeenCalled();
  });
});

/**
 * Drives representative RUM events through the redaction the `beforeSend` hook applies, so a field
 * dropped from the hook, or sent through the wrong redactor, fails here rather than reaching
 * telemetry. The redactors themselves are covered in `credential-redaction.utils.spec.ts`.
 */
describe('redactRumEvent', () => {
  it.each(['files', '%66iles'])('removes private Marketing OS filenames from upload resource and error URLs (%s)', (segment) => {
    const path = `/api/marketing-os/projects/project-a/${segment}`;
    const event = {
      resource: { url: `${ORIGIN}${path}?name=private%20brief.pdf` },
      error: { resource: { url: `${path}?name=private%20brief.pdf` } },
    };

    redactRumEvent(event, ORIGIN);

    expect(event.resource.url).toBe(`${ORIGIN}${path}?name=redacted`);
    expect(event.error.resource.url).toBe(`${path}?name=redacted`);
  });

  it.each(['assignments', 'remove', 'reactivate'])('scrubs Marketing OS admin identities in resource and error URLs for %s', (action) => {
    const admin = '/api/marketing-os/projects/project-a/admin';
    const event = {
      resource: { url: ORIGIN + admin + '/org/people/example.user/' + action },
      error: { resource: { url: admin + '/org/people?search=test%40example.org&cursor=abc&search=Example' } },
    };

    redactRumEvent(event, ORIGIN);

    expect(event.resource.url).toBe(ORIGIN + admin + '/org/people/redacted/' + action);
    expect(event.error.resource.url).toBe(admin + '/org/people?search=redacted&cursor=abc&search=redacted');
  });

  it('scrubs people-search addresses and names from resource and error resource URLs', () => {
    const event = {
      resource: { url: `${ORIGIN}/api/search/users?type=committee_member&tags=email%3Aada%2Btest%40example.com` },
      error: { resource: { url: '/api/search/users?type=committee_member&name=Ada+King' } },
    };

    redactRumEvent(event, ORIGIN);

    expect(event.resource.url).toBe(`${ORIGIN}/api/search/users?type=committee_member&tags=redacted`);
    expect(event.error.resource.url).toBe('/api/search/users?type=committee_member&name=redacted');
  });

  it('redacts every credential from the URL fields of a view event', () => {
    const event = {
      type: 'view',
      view: {
        url: `${ORIGIN}/meetings/m-1?password=${SECRET}`,
        referrer: `${ORIGIN}/invite?token=${SECRET}`,
        performance: { lcp: { resource_url: `${ORIGIN}/meetings/m-1?passcode=${SECRET}` } },
      },
    };

    redactRumEvent(event, ORIGIN);

    expect(JSON.stringify(event)).not.toContain(SECRET);
    expect(event.view.url).toBe(`${ORIGIN}/meetings/m-1?password=redacted`);
    expect(event.view.referrer).toBe(`${ORIGIN}/invite?token=redacted`);
    expect(event.view.performance.lcp.resource_url).toBe(`${ORIGIN}/meetings/m-1?passcode=redacted`);
  });

  it('strips a vote link fragment from view and resource URLs (#4363)', () => {
    const fragment = '#vote_token=v1.synthetic.secret';
    const view = { type: 'view', view: { url: `${ORIGIN}/votes/v-1${fragment}`, referrer: `${ORIGIN}/votes/v-1${fragment}` } };
    const resource = { type: 'resource', resource: { url: `${ORIGIN}/votes/v-1${fragment}` } };

    redactRumEvent(view, ORIGIN);
    redactRumEvent(resource, ORIGIN);

    expect(view.view.url).toBe(`${ORIGIN}/votes/v-1`);
    expect(view.view.referrer).toBe(`${ORIGIN}/votes/v-1`);
    expect(resource.resource.url).toBe(`${ORIGIN}/votes/v-1`);
    expect(JSON.stringify([view, resource])).not.toContain('vote_token');
  });

  it('strips a fragment from any route, keeping the path and query', () => {
    const event = { view: { url: `${ORIGIN}/anywhere?tab=2#section` } };

    redactRumEvent(event, ORIGIN);

    expect(event.view.url).toBe(`${ORIGIN}/anywhere?tab=2`);
  });

  it('redacts a relative referrer and leaves it relative', () => {
    const event = { view: { url: `${ORIGIN}/meetings/m-1`, referrer: `/meetings/m-1?password=${SECRET}` } };

    redactRumEvent(event, ORIGIN);

    expect(event.view.referrer).toBe('/meetings/m-1?password=redacted');
  });

  it('redacts the URL of a resource event', () => {
    const event = { type: 'resource', resource: { url: `${ORIGIN}/meetings/m-1?password=${SECRET}` } };

    redactRumEvent(event, ORIGIN);

    expect(event.resource.url).toBe(`${ORIGIN}/meetings/m-1?password=redacted`);
  });

  it.each(['apple', 'google'])('redacts the wallet pass token from a %s pass resource URL, relative or absolute', (platform) => {
    const path = `/api/events/test-summit/my-pass/${platform}?token=${SECRET}`;
    const absolute = { type: 'resource', resource: { url: `${ORIGIN}${path}` } };
    const relative = { type: 'resource', resource: { url: path } };

    redactRumEvent(absolute, ORIGIN);
    redactRumEvent(relative, ORIGIN);

    expect(absolute.resource.url).toBe(`${ORIGIN}/api/events/test-summit/my-pass/${platform}?token=redacted`);
    expect(relative.resource.url).toBe(`/api/events/test-summit/my-pass/${platform}?token=redacted`);
  });

  it('redacts the wallet pass token from the resource URL of an error event, and from a view URL', () => {
    const event = {
      type: 'error',
      error: { resource: { url: `${ORIGIN}/api/events/test-summit/my-pass/google?token=${SECRET}` } },
      view: { url: `${ORIGIN}/login?returnTo=${encodeURIComponent(`/api/events/test-summit/my-pass/apple?token=${SECRET}`)}` },
    };

    redactRumEvent(event, ORIGIN);

    expect(JSON.stringify(event)).not.toContain(SECRET);
    expect(event.error.resource.url).toBe(`${ORIGIN}/api/events/test-summit/my-pass/google?token=redacted`);
  });

  it('refuses to record replay on a wallet pass URL that carries a token', () => {
    expect(shouldRecordReplay(`${ORIGIN}/api/events/test-summit/my-pass/apple?token=${SECRET}`, ORIGIN)).toBe(false);
    expect(shouldRecordReplay(`${ORIGIN}/api/events/test-summit/my-pass/google?token=${SECRET}`, ORIGIN)).toBe(false);
    expect(shouldRecordReplay(`${ORIGIN}/api/events/test-summit/my-pass`, ORIGIN)).toBe(true);
  });

  it('redacts the resource URL, message and stack of an error event', () => {
    const event = {
      type: 'error',
      error: {
        resource: { url: `${ORIGIN}/public/api/meetings/m-1?password=${SECRET}` },
        message: `GET ${ORIGIN}/public/api/meetings/m-1?password=${SECRET} failed`,
        stack: `Error: boom\n    at f (${ORIGIN}/meetings/m-1?password=${SECRET}:10:5)`,
      },
    };

    redactRumEvent(event, ORIGIN);

    expect(JSON.stringify(event)).not.toContain(SECRET);
    expect(event.error.resource.url).toBe(`${ORIGIN}/public/api/meetings/m-1?password=redacted`);
    expect(event.error.message).toBe(`GET ${ORIGIN}/public/api/meetings/m-1?password=redacted failed`);
    expect(event.error.stack).toBe(`Error: boom\n    at f (${ORIGIN}/meetings/m-1?password=redacted:10:5)`);
  });

  it('redacts the source URL and invoker of every long-task script', () => {
    const event = {
      type: 'long_task',
      long_task: {
        scripts: [
          { source_url: `${ORIGIN}/meetings/m-1?password=${SECRET}`, invoker: `${ORIGIN}/meetings/m-1?passcode=${SECRET}` },
          { source_url: `${ORIGIN}/main.js` },
        ],
      },
    };

    redactRumEvent(event, ORIGIN);

    expect(JSON.stringify(event)).not.toContain(SECRET);
    expect(event.long_task.scripts[0].source_url).toBe(`${ORIGIN}/meetings/m-1?password=redacted`);
    expect(event.long_task.scripts[0].invoker).toBe(`${ORIGIN}/meetings/m-1?passcode=redacted`);
    expect(event.long_task.scripts[1].source_url).toBe(`${ORIGIN}/main.js`);
  });

  it('leaves an event without credentials, or without the redacted fields, unchanged', () => {
    const view = { view: { url: `${ORIGIN}/meetings/m-1?tab=a`, referrer: '' } };
    const action = { type: 'action', action: { target: { name: 'Join' } } };
    const before = JSON.stringify([view, action]);

    redactRumEvent(view, ORIGIN);
    redactRumEvent(action, ORIGIN);

    expect(JSON.stringify([view, action])).toBe(before);
  });
});

// Inside a frame Transcend shows no notice or Cookie settings, so RUM never starts (lfx-self-serve-ops#1438).
describe('provideDataDogRum', () => {
  const start = async (preferencesAvailable: boolean): Promise<void> => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: REQUEST_CONTEXT,
          useValue: { runtimeConfig: { ...DEFAULT_RUNTIME_CONFIG, dataDogRumApplicationId: 'app-id', dataDogRumClientId: 'client-token' } },
        },
        provideRuntimeConfig(),
        { provide: TranscendService, useValue: { preferencesAvailable } },
        provideDataDogRum(),
      ],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
  };

  afterEach(() => vi.restoreAllMocks());

  it('does not start RUM inside a frame where the consent UI is suppressed', async () => {
    const init = vi.spyOn(datadogRum, 'init').mockImplementation(() => undefined);

    await start(false);

    expect(init).not.toHaveBeenCalled();
  });

  it('starts RUM on a top-level page', async () => {
    const init = vi.spyOn(datadogRum, 'init').mockImplementation(() => undefined);

    await start(true);

    expect(init).toHaveBeenCalledTimes(1);
  });
});
