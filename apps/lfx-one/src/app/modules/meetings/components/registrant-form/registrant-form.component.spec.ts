// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { SearchService } from '@services/search.service';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';

import { RegistrantFormComponent } from './registrant-form.component';

/**
 * Covers the registrant search's shared copy (#7346): the placeholder and the help line it is described by.
 */
describe('RegistrantFormComponent — people search copy', () => {
  let fixture: ComponentFixture<RegistrantFormComponent>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: SearchService, useValue: { searchUsers: () => of([]) } }],
    });

    fixture = TestBed.createComponent(RegistrantFormComponent);
    fixture.componentRef.setInput(
      'form',
      new FormGroup({
        email: new FormControl(''),
        first_name: new FormControl(''),
        last_name: new FormControl(''),
        job_title: new FormControl(''),
        org_name: new FormControl(''),
        host: new FormControl(false),
      })
    );
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('labels the search, says what it covers and points the input at it', () => {
    const search = fixture.nativeElement.querySelector('#registrant-form-search') as HTMLInputElement;
    const help = fixture.nativeElement.querySelector('[data-testid="registrant-form-search-help"]') as HTMLElement;

    expect(fixture.nativeElement.querySelector('label[for="registrant-form-search"]')?.textContent?.trim()).toBe('Find people');
    expect(search.placeholder).toBe('Search by name, LF username or email…');
    expect(search.getAttribute('aria-describedby')).toBe('registrant-form-search-help');
    expect(help.id).toBe('registrant-form-search-help');
    expect(help.textContent?.trim()).toBe('Searches people in groups you can see, by name, LF username or email.');
  });
});
