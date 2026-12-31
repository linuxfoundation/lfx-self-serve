// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MarketingOsBotMarkComponent } from '@modules/marketing-os/components/marketing-os-bot-mark/marketing-os-bot-mark.component';
import { type Meta, type StoryObj } from '@storybook/angular';

const meta: Meta<MarketingOsBotMarkComponent> = {
  title: 'Marketing OS/Agent',
  component: MarketingOsBotMarkComponent,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'MOS-105. Use the small mark beside an agent name. Change expression and size in Controls, then check the same states in Chat with reduced motion.',
      },
    },
  },
  args: { character: 'cmo', expression: 'idle', size: 20 },
  argTypes: {
    character: { control: 'radio', options: ['cmo', 'brand', 'other'] },
    expression: { control: 'select', options: ['idle', 'welcome', 'working', 'waiting', 'done'] },
    size: { control: 'radio', options: [20, 24, 44, 54] },
  },
};
export default meta;
type Story = StoryObj<MarketingOsBotMarkComponent>;

export const Compact: Story = {};
export const Welcome: Story = { args: { size: 54, expression: 'welcome' } };
export const Working: Story = { args: { size: 44, expression: 'working' } };
export const Waiting: Story = { args: { size: 44, expression: 'waiting' } };
export const Done: Story = { args: { size: 44, expression: 'done' } };
export const BrandManager: Story = { args: { character: 'brand', size: 54, expression: 'welcome' } };
export const Fallback: Story = { args: { character: 'other' } };
