// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { googleMonitorRowName } from './campaign-google-monitor-row.utils';

describe('googleMonitorRowName (#7246)', () => {
  it('titles a row by its event and shows the full name under it, so rows sharing an event differ', () => {
    const emea = googleMonitorRowName('T&C | Evergreen | EMEA | Conversions | Intent | Search | CNCF', 'Evergreen');
    const apac = googleMonitorRowName('T&C | Evergreen | APAC | Conversions | Intent | Search | CNCF', 'Evergreen');
    expect(emea).toEqual({ title: 'Evergreen', fullName: 'T&C | Evergreen | EMEA | Conversions | Intent | Search | CNCF' });
    expect(apac.title).toBe(emea.title);
    expect(apac.fullName).not.toBe(emea.fullName);
  });

  it('titles a name outside the convention by the full name, without repeating it', () => {
    expect(googleMonitorRowName('Brand search', '')).toEqual({ title: 'Brand search', fullName: null });
    expect(googleMonitorRowName('Brand search', undefined)).toEqual({ title: 'Brand search', fullName: null });
    expect(googleMonitorRowName('Brand search', 'Brand search')).toEqual({ title: 'Brand search', fullName: null });
  });

  it('treats a blank event name as none, and never shows a blank full name', () => {
    expect(googleMonitorRowName(' X | Y ', '  ')).toEqual({ title: 'X | Y', fullName: null });
    expect(googleMonitorRowName('', '')).toEqual({ title: '', fullName: null });
  });
});
