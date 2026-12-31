// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MarketingOsModelSettings } from '@lfx-one/shared/interfaces';
import { MarketingOsService } from '@services/marketing-os.service';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { MarketingOsModelSettingsComponent } from './marketing-os-model-settings.component';

describe('MarketingOsModelSettingsComponent', () => {
  const base = '/api/marketing-os/projects/a';
  const path = base + '/model-settings';
  const choice = { model: 'google/gemini-4-neon', provider: 'openrouter' as const, keyReference: 'OPENROUTER_DEFAULT' };
  const config: MarketingOsModelSettings = {
    standard: { model: 'local', provider: 'ollama', keyReference: null },
    saved: { ...choice, createdAt: '2026-12-30', revision: 1 },
    revision: 1,
    options: {
      ollama: { models: ['local'], message: null },
      openrouter: { models: [], exact: true, hasKey: true, keys: ['OPENROUTER_DEFAULT'], paidCalls: 'available' },
    },
  };
  const sample = 'test-value-only-123456';
  let fixture: ComponentFixture<MarketingOsModelSettingsComponent>;
  let http: HttpTestingController;
  let service: MarketingOsService;
  const find = (id: string) => fixture.nativeElement.querySelector(`[data-testid="marketing-os-model-${id}"]`) as HTMLElement | null;
  const field = () => find('key')!.querySelector('input')!;
  const press = (name: string) => find(name)!.querySelector('button')!.click();
  const typeKey = (value: string) => {
    field().value = value;
    field().dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  };
  const mount = (enabled = true, settings = config) => {
    service.open('a');
    http.expectOne(base + '/session').flush({ role: 'admin', features: { modelSettings: enabled } }, { headers: { 'MOS-Account': 'a1' } });
    fixture = TestBed.createComponent(MarketingOsModelSettingsComponent);
    fixture.detectChanges();
    if (enabled) http.expectOne(path).flush(settings);
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(MarketingOsService);
  });
  afterEach(() => http.verify());

  it('makes no initial read when the permission is missing during navigation', () => {
    mount(false);
    http.expectNone(path);
    expect(find('key')).toBeNull();
  });

  it('offers the foundation suggestion but requires a key before first use when the relay has no fallback', () => {
    mount(true, {
      ...config,
      saved: null,
      revision: 0,
      options: { ...config.options, openrouter: { ...config.options.openrouter!, hasKey: false, requiresKey: true, suggestedModel: choice.model } },
    });
    fixture.componentInstance['chooseProvider']('openrouter');
    fixture.detectChanges();
    expect(find('id')!.querySelector('input')!.value).toBe(choice.model);
    expect(find('test')!.querySelector('button')!.disabled).toBe(true);
    expect(find('save')!.querySelector('button')!.disabled).toBe(true);
    typeKey(sample);
    expect(find('test')!.querySelector('button')!.disabled).toBe(false);
  });

  it('explains incomplete keys before testing or saving and preserves the current choice', () => {
    mount();
    typeKey('short');
    for (const action of ['test', 'save']) {
      press(action);
      fixture.detectChanges();
      expect(find('error')?.textContent).toContain('full OpenRouter API key');
      expect(find('current')?.textContent).toContain(choice.model);
      http.expectNone((request) => request.method === 'POST');
    }
  });

  it('keeps an existing key private and submits a blank replacement as an omission', () => {
    mount();
    expect(field().type).toBe('password');
    expect(field().value).toBe('');
    press('test');
    const request = http.expectOne(path + '/test');
    expect(request.request.body).toEqual(choice);
    request.flush({ ok: true });
    fixture.detectChanges();
    expect(find('success')?.textContent).toContain('verified');
    typeKey(sample);
    expect(find('success')).toBeNull();
    press('test');
    const retry = http.expectOne(path + '/test');
    expect(retry.request.body).toEqual({ ...choice, apiKey: sample });
    retry.flush({ ok: false, code: 'MODEL_KEY_REFUSED', message: sample });
    fixture.detectChanges();
    expect(find('error')?.textContent).toContain('rejected');
    expect(fixture.nativeElement.innerHTML).not.toContain(sample);
    expect(find('current')?.textContent).toContain(choice.model);
  });

  it('re-reads the saved model and clears a replacement key after a successful save', () => {
    mount();
    typeKey(sample);
    press('save');
    const save = http.expectOne(path);
    expect(save.request.body).toEqual({ choice, revision: 1, apiKey: sample });
    expect(save.request.headers.get('MOS-Account')).toBe('a1');
    save.flush({ saved: { ...config.saved, revision: 2 } });
    http.expectOne(path).flush({ ...config, revision: 2 });
    fixture.detectChanges();
    expect(field().value).toBe('');
    expect(find('success')?.textContent).toContain('saved');
  });

  it('keeps the current model visible and requires a reload after a revision conflict', () => {
    mount();
    press('save');
    http.expectOne(path).flush({ code: 'MODEL_SETTINGS_CHANGED' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(find('error')?.textContent).toContain('Reload');
    expect(find('current')?.textContent).toContain(choice.model);
    expect(find('save')!.querySelector('button')!.disabled).toBe(true);
  });

  it('cancels the check and removes the password field when the session ends', () => {
    mount();
    typeKey(sample);
    press('test');
    const test = http.expectOne(path + '/test');
    service.close();
    fixture.detectChanges();
    expect(test.cancelled).toBe(true);
    expect(find('key')).toBeNull();
    expect(find('current')).toBeNull();
  });
});
