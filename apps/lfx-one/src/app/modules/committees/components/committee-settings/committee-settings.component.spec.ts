// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { SLACK_INCOMING_WEBHOOK_URL_PATTERN } from '@lfx-one/shared/constants';
import { groupLinkUrl } from '@lfx-one/shared/validators';
import { beforeEach, describe, expect, it } from 'vitest';

import { CommitteeSettingsComponent } from './committee-settings.component';

/** Runs the real component's signals without rendering its cards for state-only assertions. */
@Component({ selector: 'lfx-committee-settings-state-only', template: '' })
class StateOnlyCommitteeSettingsComponent extends CommitteeSettingsComponent {}

/** Mirrors committee-settings-tab.component.ts's real FormGroup shape — every control the template's other cards (member visibility, join mode, feature toggles) reference via formControlName must exist or Angular throws NG01203. chat_webhook_url carries the real Validators.pattern too, not just the same key, so a test asserting form-invalid behavior around it is actually exercising that validator. */
function buildForm(): FormGroup {
  return new FormGroup({
    member_visibility: new FormControl('hidden'),
    join_mode: new FormControl('invite_only'),
    business_email_required: new FormControl(false),
    enable_voting: new FormControl(false),
    is_audit_enabled: new FormControl(false),
    public: new FormControl(false),
    sso_group_enabled: new FormControl(false),
    show_meeting_attendees: new FormControl(false),
    members_can_view_social_listening: new FormControl(false),
    chat_channel: new FormControl<string | null>(null),
    repository: new FormControl<string | null>(null, groupLinkUrl()),
    chat_webhook_url: new FormControl<string | null>(null, [Validators.pattern(SLACK_INCOMING_WEBHOOK_URL_PATTERN)]),
  });
}

describe('CommitteeSettingsComponent — Slack webhook card', () => {
  let fixture: ComponentFixture<CommitteeSettingsComponent>;
  let form: FormGroup;

  beforeEach(async () => {
    // provideRouter/provideNoopAnimations are needed by sibling cards this component also
    // renders (the info banner's lfx-message uses an animation trigger; lfx-button supports
    // routerLink) — not by the Slack webhook card itself, but the whole component compiles as
    // one unit.
    await TestBed.configureTestingModule({
      imports: [CommitteeSettingsComponent],
      providers: [provideRouter([]), provideNoopAnimations()],
    }).compileComponents();
    fixture = TestBed.createComponent(CommitteeSettingsComponent);
    form = buildForm();
    fixture.componentRef.setInput('form', form);
    fixture.componentRef.setInput('showSlackWebhook', true);
  });

  // data-testid lands on <lfx-button>'s host element, two Angular component boundaries above the
  // native <button> PrimeNG's <p-button> actually renders internally — .click() on the host
  // itself doesn't reach it, so this queries the descendant native button.
  function button(testId: string): HTMLButtonElement {
    const el = fixture.nativeElement.querySelector(`[data-testid="${testId}"] button`);
    if (!el) throw new Error(`no native button rendered inside ${testId}`);
    return el as HTMLButtonElement;
  }

  it('shows the Configured badge, not the input, when slackWebhookInputVisible is false', async () => {
    fixture.componentRef.setInput('slackWebhookInputVisible', false);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('[data-testid="settings-slack-webhook-configured"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="settings-slack-webhook-input"]')).toBeNull();
  });

  it('shows the input, not the badge, when slackWebhookInputVisible is true', async () => {
    fixture.componentRef.setInput('slackWebhookInputVisible', true);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('[data-testid="settings-slack-webhook-input"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="settings-slack-webhook-configured"]')).toBeNull();
  });

  it("doesn't dangle the card heading's for attribute at an element that doesn't exist yet, and actually associates with the native input (not the non-labelable <lfx-input-text> host) once it does", async () => {
    fixture.componentRef.setInput('slackWebhookInputVisible', false);
    await fixture.whenStable();
    const heading = fixture.nativeElement.querySelector('[data-testid="settings-slack-webhook-label"]');
    expect(heading?.getAttribute('for')).toBeNull();

    fixture.componentRef.setInput('slackWebhookInputVisible', true);
    await fixture.whenStable();
    expect(heading?.getAttribute('for')).toBe('slack-webhook');
    // Exactly one #slack-webhook element, and it must be the labelable native <input> — not the
    // <lfx-input-text> host too (a static `id=` on a custom element lands on both, which would
    // let `for` resolve to the host, the first match in document order, and silently fail to
    // associate with anything a screen reader can focus).
    const matches = fixture.nativeElement.querySelectorAll('#slack-webhook');
    expect(matches).toHaveLength(1);
    expect(matches[0].tagName).toBe('INPUT');
    // The direct semantic check: HTMLLabelElement.control is the actual association the browser
    // (and assistive tech) uses — asserting it directly means this test doesn't depend on the
    // reviewer re-deriving "first match in tree order, must be labelable" from the count + tag.
    expect((heading as HTMLLabelElement).control).toBe(matches[0]);
  });

  it('masks the webhook input from Datadog Session Replay — this app runs defaultPrivacyLevel: "allow", so an unmasked field would record the bearer credential verbatim', async () => {
    fixture.componentRef.setInput('slackWebhookInputVisible', true);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('[data-testid="settings-slack-webhook-input"]')?.getAttribute('data-dd-privacy')).toBe('mask');
  });

  it("Remove clears and dirties the control, and emits both startEditingSlackWebhookUrl and removeSlackWebhookStaged — saveSettings' payload gate needs the latter to tell an intentional removal apart from Replace-then-cleared", async () => {
    form.controls['chat_webhook_url'].setValue('https://hooks.slack.com/services/T1/B1/X');
    form.controls['chat_webhook_url'].markAsPristine();
    fixture.componentRef.setInput('slackWebhookInputVisible', false);
    await fixture.whenStable();

    const startEditingEmitted: void[] = [];
    const removeStagedEmitted: void[] = [];
    fixture.componentInstance.startEditingSlackWebhookUrl.subscribe(() => startEditingEmitted.push(undefined));
    fixture.componentInstance.removeSlackWebhookStaged.subscribe(() => removeStagedEmitted.push(undefined));

    button('settings-slack-webhook-remove-button').click();

    expect(form.controls['chat_webhook_url'].value).toBe('');
    expect(form.controls['chat_webhook_url'].dirty).toBe(true);
    expect(startEditingEmitted).toHaveLength(1);
    expect(removeStagedEmitted).toHaveLength(1);
  });

  it('Cancel resets the control to pristine/null and emits cancelEditingSlackWebhookUrl — unblocks [disabled]="form.invalid" on a half-typed URL', async () => {
    form.controls['chat_webhook_url'].setValue('https://not-a-valid-slack-url');
    form.controls['chat_webhook_url'].markAsDirty();
    fixture.componentRef.setInput('slackWebhookInputVisible', true);
    await fixture.whenStable();
    // The claim this test is actually pinning: a half-typed URL genuinely wedges the form via
    // the real Validators.pattern, not just a same-named control with no validator attached.
    expect(form.invalid).toBe(true);

    const emitted: void[] = [];
    fixture.componentInstance.cancelEditingSlackWebhookUrl.subscribe(() => emitted.push(undefined));

    button('settings-slack-webhook-cancel-button').click();

    expect(form.controls['chat_webhook_url'].value).toBeNull();
    expect(form.controls['chat_webhook_url'].pristine).toBe(true);
    expect(form.valid).toBe(true);
    expect(emitted).toHaveLength(1);
  });

  it('shows a validation error for a half-typed URL as soon as it goes dirty, not just on blur — matches the disabled-Save moment', async () => {
    form.controls['chat_webhook_url'].setValue('https://not-a-valid-slack-url');
    form.controls['chat_webhook_url'].markAsDirty();
    fixture.componentRef.setInput('slackWebhookInputVisible', true);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('[data-testid="settings-slack-webhook-error"]')).not.toBeNull();
  });

  it('shows the removal-staged hint when slackWebhookRemovalStaged is true, and hides it otherwise', async () => {
    fixture.componentRef.setInput('slackWebhookInputVisible', true);
    fixture.componentRef.setInput('slackWebhookRemovalStaged', true);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[data-testid="settings-slack-webhook-removal-staged-hint"]')).not.toBeNull();

    fixture.componentRef.setInput('slackWebhookRemovalStaged', false);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[data-testid="settings-slack-webhook-removal-staged-hint"]')).toBeNull();
  });

  it('shows no validation error for a valid, dirty URL', async () => {
    form.controls['chat_webhook_url'].setValue('https://hooks.slack.com/services/T1/B1/X');
    form.controls['chat_webhook_url'].markAsDirty();
    fixture.componentRef.setInput('slackWebhookInputVisible', true);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('[data-testid="settings-slack-webhook-error"]')).toBeNull();
  });

  it('labels the button "Clear" when no webhook is configured yet (nothing to cancel back to) and "Cancel" when one is (backing out of Replace)', async () => {
    fixture.componentRef.setInput('slackWebhookInputVisible', true);

    fixture.componentRef.setInput('slackWebhookConfigured', false);
    await fixture.whenStable();
    expect(button('settings-slack-webhook-cancel-button').textContent?.trim()).toBe('Clear');

    fixture.componentRef.setInput('slackWebhookConfigured', true);
    await fixture.whenStable();
    expect(button('settings-slack-webhook-cancel-button').textContent?.trim()).toBe('Cancel');
  });

  it('disables Cancel (like Remove and Replace) when the form is disabled — read-only Auditor access must not leave one live control in an otherwise disabled card', async () => {
    fixture.componentRef.setInput('slackWebhookInputVisible', true);
    form.disable();
    await fixture.whenStable();

    const cancelButton = button('settings-slack-webhook-cancel-button');
    expect(cancelButton.disabled).toBe(true);

    const emitted: void[] = [];
    fixture.componentInstance.cancelEditingSlackWebhookUrl.subscribe(() => emitted.push(undefined));
    cancelButton.click();
    await fixture.whenStable();

    expect(emitted).toHaveLength(0);
  });

  it('disables Remove/Replace and shows a hint when impersonating — inferred from the impersonating input directly, not from the control being disabled for some other reason', async () => {
    fixture.componentRef.setInput('slackWebhookInputVisible', false);
    fixture.componentRef.setInput('impersonating', true);
    await fixture.whenStable();

    expect(button('settings-slack-webhook-remove-button').disabled).toBe(true);
    expect(button('settings-slack-webhook-replace-button').disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('[data-testid="settings-slack-webhook-impersonating-hint"]')).not.toBeNull();
  });

  it('disables Cancel when impersonating, on the input-visible branch', async () => {
    fixture.componentRef.setInput('slackWebhookInputVisible', true);
    fixture.componentRef.setInput('impersonating', true);
    await fixture.whenStable();

    expect(button('settings-slack-webhook-cancel-button').disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('[data-testid="settings-slack-webhook-impersonating-hint"]')).not.toBeNull();
  });

  it('does not show the impersonating hint when the form is disabled for an unrelated reason (read-only Auditor access)', async () => {
    fixture.componentRef.setInput('slackWebhookInputVisible', false);
    form.disable();
    await fixture.whenStable();

    expect(button('settings-slack-webhook-remove-button').disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('[data-testid="settings-slack-webhook-impersonating-hint"]')).toBeNull();
  });

  it('does not render the Slack webhook card at all when showSlackWebhook is false (e.g. the create/edit wizard, whose form has no chat_webhook_url control)', async () => {
    fixture.componentRef.setInput('showSlackWebhook', false);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('[data-testid="settings-slack-webhook-card"]')).toBeNull();
  });
});

describe('CommitteeSettingsComponent — org-requirement notes on voting and business-email features', () => {
  let fixture: ComponentFixture<CommitteeSettingsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CommitteeSettingsComponent],
      providers: [provideRouter([]), provideNoopAnimations()],
    }).compileComponents();
    fixture = TestBed.createComponent(CommitteeSettingsComponent);
    fixture.componentRef.setInput('form', buildForm());
    await fixture.whenStable();
  });

  it('shows an org-requirement note on the business_email_required feature card', () => {
    const note = fixture.nativeElement.querySelector('[data-testid="feature-org-note-business_email_required"]');
    expect(note).not.toBeNull();
    expect(note?.textContent?.trim()).toContain('company name and URL');
  });

  it('shows an org-requirement note on the enable_voting feature card', () => {
    const note = fixture.nativeElement.querySelector('[data-testid="feature-org-note-enable_voting"]');
    expect(note).not.toBeNull();
    expect(note?.textContent?.trim()).toContain('company name and URL');
  });

  it('does not show an org-requirement note on features that have no note (e.g. is_audit_enabled, public)', () => {
    expect(fixture.nativeElement.querySelector('[data-testid="feature-org-note-is_audit_enabled"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="feature-org-note-public"]')).toBeNull();
  });
});

describe('CommitteeSettingsComponent — chat-channel / repository label association', () => {
  let fixture: ComponentFixture<CommitteeSettingsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CommitteeSettingsComponent],
      providers: [provideRouter([]), provideNoopAnimations()],
    }).compileComponents();
    fixture = TestBed.createComponent(CommitteeSettingsComponent);
    fixture.componentRef.setInput('form', buildForm());
    await fixture.whenStable();
  });

  // Regression guard for the [id] binding fix: a static id= on chat-channel/repository would
  // silently "work" again (both a `label[for]` and a passing-looking DOM query) while actually
  // resolving to the non-labelable <lfx-input-text> host, same failure mode the Slack webhook
  // card had. Table-driven so a future editor "simplifying" [id] back to id= on either card
  // fails a test instead of shipping an unlabeled field.
  it.each([
    ['chat-channel', 'settings-chat-channel-input'],
    ['repository', 'settings-repository-input'],
  ])("associates the %s label with its own native input, not the lfx-input-text host or a different card's input", async (id, inputTestId) => {
    const label = fixture.nativeElement.querySelector(`label[for="${id}"]`) as HTMLLabelElement;
    expect(label).toBeTruthy();
    expect(label.control?.tagName).toBe('INPUT');
    // Contained by the matching data-testid, not just any native input — catches the two ids
    // being swapped, which a bare `tagName === 'INPUT'` check would miss.
    expect(fixture.nativeElement.querySelector(`[data-testid="${inputTestId}"]`)?.contains(label.control)).toBe(true);
  });

  it('labels the field Repository and binds the repository control', () => {
    expect(fixture.nativeElement.querySelector('label[for="repository"]')?.textContent?.trim()).toBe('Repository');
    expect(fixture.nativeElement.querySelector('label[for="website"]')).toBeNull();
  });

  it('shows an error for an invalid repository URL once touched', async () => {
    const input = fixture.nativeElement.querySelector('[data-testid="settings-repository-input"] input') as HTMLInputElement;
    const type = async (value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('blur'));
      await fixture.whenStable();
    };
    const error = () => fixture.nativeElement.querySelector('[data-testid="settings-repository-error"]');

    await type('not a url');
    expect(error()?.textContent?.trim()).toBe('Please enter a valid URL');

    await type('https://github.com/org/repo');
    expect(error()).toBeNull();
  });

  it('shows the error for an invalid stored repository before the field is touched', async () => {
    const form = buildForm();
    form.get('repository')!.setValue('github.com/org/repo');
    fixture = TestBed.createComponent(CommitteeSettingsComponent);
    fixture.componentRef.setInput('form', form);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('[data-testid="settings-repository-error"]')).toBeTruthy();
  });
});

describe('CommitteeSettingsComponent — Social Listening toggle is Board only', () => {
  let fixture: ComponentFixture<CommitteeSettingsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CommitteeSettingsComponent],
      providers: [provideRouter([]), provideNoopAnimations()],
    }).compileComponents();
    fixture = TestBed.createComponent(CommitteeSettingsComponent);
    fixture.componentRef.setInput('form', buildForm());
  });

  function hasToggle(): boolean {
    return !!fixture.nativeElement.querySelector('[data-testid="feature-members_can_view_social_listening"]');
  }

  it('shows the toggle for a Board group', async () => {
    fixture.componentRef.setInput('category', 'Board');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(hasToggle()).toBe(true);
  });

  it('hides the toggle for any other group or no category', async () => {
    fixture.componentRef.setInput('category', 'Working Group');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(hasToggle()).toBe(false);

    fixture.componentRef.setInput('category', null);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(hasToggle()).toBe(false);
  });
});

describe('CommitteeSettingsComponent — SSO group name', () => {
  let fixture: ComponentFixture<CommitteeSettingsComponent>;
  let form: FormGroup;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CommitteeSettingsComponent],
      providers: [provideRouter([]), provideNoopAnimations()],
    }).compileComponents();
    fixture = TestBed.createComponent(CommitteeSettingsComponent);
    form = buildForm();
    fixture.componentRef.setInput('form', form);
  });

  function ssoLine(): HTMLElement | null {
    return fixture.nativeElement.querySelector('[data-testid="feature-sso_group_enabled"] [data-testid="settings-sso-group-name"]');
  }

  function ssoValue(): HTMLElement | null {
    return fixture.nativeElement.querySelector('[data-testid="settings-sso-group-name-value"]');
  }

  async function render(
    toggles: { public: boolean; sso_group_enabled: boolean },
    ssoGroupName: string | null | undefined,
    showSsoGroupName = true
  ): Promise<void> {
    form.patchValue(toggles);
    if (showSsoGroupName) {
      fixture.componentRef.setInput('showSsoGroupName', true);
    }
    fixture.componentRef.setInput('ssoGroupName', ssoGroupName);
    await fixture.whenStable();
  }

  it('shows the saved name inside the Enable SSO Group card for a public group', async () => {
    await render({ public: true, sso_group_enabled: false }, 'example-wg');

    expect(ssoLine()?.textContent).toContain('SSO Group Name:');
    expect(ssoValue()?.textContent?.trim()).toBe('example-wg');
    expect(ssoValue()?.classList.contains('italic')).toBe(false);
  });

  it('keeps the full long SSO name and provides shrinkable text beside a fixed-width toggle', async () => {
    const name = `example-${'a'.repeat(100)}`;
    await render({ public: true, sso_group_enabled: false }, name);

    const line = ssoLine()!;
    const text = line.parentElement!;
    const iconAndText = text.parentElement!;
    const toggle = fixture.nativeElement.querySelector('[data-testid="toggle-sso_group_enabled"]') as HTMLElement;

    expect(ssoValue()?.textContent?.trim()).toBe(name);
    // jsdom does not lay out text; these guard the CSS hooks, not measured browser geometry.
    expect(line.classList.contains('[overflow-wrap:anywhere]')).toBe(true);
    expect(text.classList.contains('min-w-0')).toBe(true);
    expect(text.classList.contains('flex-1')).toBe(true);
    expect(iconAndText.classList.contains('min-w-0')).toBe(true);
    expect(iconAndText.classList.contains('flex-1')).toBe(true);
    expect(iconAndText.firstElementChild?.classList.contains('shrink-0')).toBe(true);
    expect(toggle.classList.contains('shrink-0')).toBe(true);
  });

  it('does not render the line when neither public nor SSO is enabled', async () => {
    await render({ public: false, sso_group_enabled: false }, 'example-wg');

    expect(ssoLine()).toBeNull();
  });

  it('shows the pending copy, never a blank or "undefined", when the group has no saved name', async () => {
    await render({ public: true, sso_group_enabled: false }, undefined);

    expect(ssoValue()?.textContent?.trim()).toBe('Generated when you save');
    expect(ssoValue()?.classList.contains('italic')).toBe(true);
    expect(ssoLine()?.textContent).not.toContain('undefined');
  });

  it('follows the live, unsaved Enable SSO Group toggle', async () => {
    await render({ public: false, sso_group_enabled: false }, null);
    expect(ssoLine()).toBeNull();

    form.controls['sso_group_enabled'].setValue(true);
    await fixture.whenStable();
    expect(ssoValue()?.textContent?.trim()).toBe('Generated when you save');

    form.controls['sso_group_enabled'].setValue(false);
    await fixture.whenStable();
    expect(ssoLine()).toBeNull();
  });

  it('does not render the line when showSsoGroupName is unset (the create and edit wizard opt out), even for a public group', async () => {
    await render({ public: true, sso_group_enabled: true }, 'example-wg', false);

    expect(ssoLine()).toBeNull();
  });
});

describe('CommitteeSettingsComponent — SSO group name state-only', () => {
  let fixture: ComponentFixture<StateOnlyCommitteeSettingsComponent>;
  let form: FormGroup;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StateOnlyCommitteeSettingsComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(StateOnlyCommitteeSettingsComponent);
    form = buildForm();
    form.patchValue({ public: true, sso_group_enabled: false });
    fixture.componentRef.setInput('form', form);
    fixture.componentRef.setInput('showSsoGroupName', true);
    fixture.componentRef.setInput('ssoGroupName', 'example-wg');
    await fixture.whenStable();
  });

  it('retains the saved name state when the form is disabled for read-only Auditor access', async () => {
    form.disable();
    await fixture.whenStable();

    expect(fixture.componentInstance.ssoGroupNameDisplay()).toEqual({ value: 'example-wg', pending: false });
  });

  it('retains the saved name state when only the public toggle is disabled, which drops it from the form value', async () => {
    form.controls['public'].disable();
    await fixture.whenStable();

    expect(fixture.componentInstance.ssoGroupNameDisplay()).toEqual({ value: 'example-wg', pending: false });
  });
});
