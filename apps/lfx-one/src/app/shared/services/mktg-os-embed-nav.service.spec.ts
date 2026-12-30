// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MKTG_OS_EMBED_NAV_STORAGE_PREFIX } from '@lfx-one/shared/constants';
import type { MktgOsEmbedNavNode } from '@lfx-one/shared/interfaces';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { MktgOsEmbedNavService } from './mktg-os-embed-nav.service';
import { UserService } from './user.service';

const ORIGIN = 'https://aaif.marketing.example.org';
const OTHER_ORIGIN = 'https://tlf.marketing.example.org';
const SAMPLE_NAV: MktgOsEmbedNavNode[] = [
  { kind: 'page', label: 'Overview', path: '/' },
  { kind: 'bot', label: 'Editorial Bot', path: '/bots/editorial' },
];

describe('MktgOsEmbedNavService', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
    TestBed.resetTestingModule();
  });

  function createService(username: string | null): MktgOsEmbedNavService {
    TestBed.resetTestingModule();
    const viewerUsername = signal<string | null>(username);
    TestBed.configureTestingModule({
      providers: [{ provide: UserService, useValue: { viewerUsername } }],
    });
    const service = TestBed.inject(MktgOsEmbedNavService);
    TestBed.tick();
    return service;
  }

  it('stores remembered navigation under a per-person key so another user on the same browser never sees it (L-5 / A16)', () => {
    const alice = createService('alice.user');
    alice.report('aaif', ORIGIN, SAMPLE_NAV);

    expect(window.localStorage.getItem(`${MKTG_OS_EMBED_NAV_STORAGE_PREFIX}alice.user`)).not.toBeNull();
    expect(window.localStorage.getItem(MKTG_OS_EMBED_NAV_STORAGE_PREFIX)).toBeNull();
    expect(alice.itemsFor('aaif', ORIGIN)).toEqual(SAMPLE_NAV);

    // Another person opening LFX One on the same browser starts with empty navigation.
    const bob = createService('bob.user');
    expect(bob.itemsFor('aaif', ORIGIN)).toEqual([]);

    // Returning as the first person restores their own remembered navigation.
    const aliceReloaded = createService('alice.user');
    expect(aliceReloaded.itemsFor('aaif', ORIGIN)).toEqual(SAMPLE_NAV);
    expect(aliceReloaded.itemsFor('aaif', OTHER_ORIGIN)).toEqual([]);
  });

  it('does not write or read storage when no username is signed in', () => {
    window.localStorage.setItem(MKTG_OS_EMBED_NAV_STORAGE_PREFIX, JSON.stringify({ [`${ORIGIN} aaif`]: SAMPLE_NAV }));

    const anonymous = createService(null);
    expect(anonymous.itemsFor('aaif', ORIGIN)).toEqual([]);

    anonymous.report('aaif', ORIGIN, SAMPLE_NAV);
    expect(anonymous.itemsFor('aaif', ORIGIN)).toEqual(SAMPLE_NAV);
    expect(window.localStorage.length).toBe(1);
  });

  it('drops tampered or invalid entries when reading back from storage', () => {
    window.localStorage.setItem(
      `${MKTG_OS_EMBED_NAV_STORAGE_PREFIX}alice.user`,
      JSON.stringify({
        [`${ORIGIN} aaif`]: [
          { kind: 'page', label: 'Good', path: '/files' },
          { kind: 'page', label: 'Evil', path: '//attacker.example/x' },
        ],
      })
    );

    const alice = createService('alice.user');
    expect(alice.itemsFor('aaif', ORIGIN)).toEqual([{ kind: 'page', label: 'Good', path: '/files' }]);
  });

  it('loads remembered navigation when viewer identity arrives late and resets on user switch', () => {
    window.localStorage.setItem(`${MKTG_OS_EMBED_NAV_STORAGE_PREFIX}alice.user`, JSON.stringify({ [`${ORIGIN} aaif`]: SAMPLE_NAV }));
    window.localStorage.setItem(
      `${MKTG_OS_EMBED_NAV_STORAGE_PREFIX}bob.user`,
      JSON.stringify({ [`${ORIGIN} aaif`]: [{ kind: 'page', label: 'Files', path: '/files' }] })
    );

    TestBed.resetTestingModule();
    const viewerUsername = signal<string | null>(null);
    TestBed.configureTestingModule({
      providers: [{ provide: UserService, useValue: { viewerUsername } }],
    });
    const service = TestBed.inject(MktgOsEmbedNavService);
    TestBed.tick();
    expect(service.itemsFor('aaif', ORIGIN)).toEqual([]);

    viewerUsername.set('alice.user');
    TestBed.tick();
    expect(service.itemsFor('aaif', ORIGIN)).toEqual(SAMPLE_NAV);

    viewerUsername.set('bob.user');
    TestBed.tick();
    expect(service.itemsFor('aaif', ORIGIN)).toEqual([{ kind: 'page', label: 'Files', path: '/files' }]);

    viewerUsername.set(null);
    TestBed.tick();
    expect(service.itemsFor('aaif', ORIGIN)).toEqual([]);
  });

  it('preserves and persists navigation reported before viewer identity arrives', () => {
    window.localStorage.setItem(
      `${MKTG_OS_EMBED_NAV_STORAGE_PREFIX}alice.user`,
      JSON.stringify({ [`${OTHER_ORIGIN} tlf`]: [{ kind: 'page', label: 'Files', path: '/files' }] })
    );

    TestBed.resetTestingModule();
    const viewerUsername = signal<string | null>(null);
    TestBed.configureTestingModule({
      providers: [{ provide: UserService, useValue: { viewerUsername } }],
    });
    const service = TestBed.inject(MktgOsEmbedNavService);
    TestBed.tick();

    service.report('aaif', ORIGIN, SAMPLE_NAV);
    expect(service.itemsFor('aaif', ORIGIN)).toEqual(SAMPLE_NAV);

    viewerUsername.set('alice.user');
    TestBed.tick();

    expect(service.itemsFor('aaif', ORIGIN)).toEqual(SAMPLE_NAV);
    expect(service.itemsFor('tlf', OTHER_ORIGIN)).toEqual([{ kind: 'page', label: 'Files', path: '/files' }]);
    const persisted = JSON.parse(window.localStorage.getItem(`${MKTG_OS_EMBED_NAV_STORAGE_PREFIX}alice.user`) ?? '{}');
    expect(persisted[`${ORIGIN} aaif`]).toEqual(SAMPLE_NAV);
  });
});
