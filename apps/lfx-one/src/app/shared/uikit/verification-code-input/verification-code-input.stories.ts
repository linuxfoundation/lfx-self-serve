// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { moduleMetadata, type Meta, type StoryObj } from '@storybook/angular';

import { UiVerificationCodeInputComponent } from './verification-code-input.component';

const meta: Meta<UiVerificationCodeInputComponent> = {
  title: 'Uikit/Verification Code Input',
  component: UiVerificationCodeInputComponent,
  decorators: [moduleMetadata({ imports: [ReactiveFormsModule] })],
  render: (args) => ({
    props: { ...args, code: new FormControl('') },
    template: `<lfx-ui-verification-code-input [formControl]="code" [ariaLabel]="ariaLabel" />`,
  }),
};
export default meta;
type Story = StoryObj<UiVerificationCodeInputComponent>;

export const Empty: Story = {};
/** Typed digits show as dots. */
export const PartlyFilled: Story = {
  render: (args) => ({ props: { ...args, code: new FormControl('482') }, template: `<lfx-ui-verification-code-input [formControl]="code" />` }),
};
export const Disabled: Story = {
  render: (args) => ({
    props: { ...args, code: new FormControl({ value: '482913', disabled: true }) },
    template: `<lfx-ui-verification-code-input [formControl]="code" />`,
  }),
};
