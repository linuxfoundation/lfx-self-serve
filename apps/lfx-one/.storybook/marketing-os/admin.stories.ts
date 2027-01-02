// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import type { MarketingOsEmailSettings, MarketingOsOrgPerson, MarketingOsOrgRole } from '@lfx-one/shared/interfaces';
import { MarketingOsAdminEmailComponent } from '@modules/marketing-os/components/marketing-os-admin/marketing-os-admin-controls.component';
import { MarketingOsAdminHubComponent } from '@modules/marketing-os/components/marketing-os-admin/marketing-os-admin-hub.component';
import { MarketingOsAdminPeopleComponent } from '@modules/marketing-os/components/marketing-os-admin/marketing-os-admin-people.component';
import type { Meta, StoryObj } from '@storybook/angular';
import { NEVER, of, throwError } from 'rxjs';
import { expect, userEvent, within } from 'storybook/test';

import { page, StoryPageComponent } from './story-page';

const meta: Meta<StoryPageComponent> = {
  title: 'Marketing OS/Admin',
  component: StoryPageComponent,
  parameters: {
    docs: {
      story: { inline: false, height: '760px' },
      description: { component: 'Example settings for one foundation. No roles are changed and no email is sent.' },
    },
  },
};
export default meta;
type Story = StoryObj<StoryPageComponent>;

function hub(admin: boolean): Story {
  return {
    decorators: [
      page('admin', MarketingOsAdminHubComponent, () => ({
        session: signal({ role: admin ? 'admin' : 'marketing_admin', features: { modelSettings: admin, usage: admin } }),
        ended$: NEVER,
        getBotAdminSummary: (days: number) =>
          of({
            days,
            totals: { bots: 2, activeBots: 1, conversations: days * 2, previousConversations: days },
            bots: [
              { botId: 'general-assistant', conversations: days * 2, previousConversations: days, status: 'active' },
              { botId: 'brand-manager', conversations: 0, previousConversations: 0, status: 'quiet' },
            ],
          }),
      })),
    ],
  };
}

export const Overview: Story = {
  ...hub(true),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId('marketing-os-admin-card-credentials')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: '7d' }));
    await expect(await canvas.findByText('Previous 7 days')).toBeVisible();
  },
};

export const MarketingAdmin: Story = {
  ...hub(false),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId('marketing-os-admin-card-people')).toBeVisible();
    await expect(canvas.queryByTestId('marketing-os-admin-card-credentials')).toBeNull();
    await expect(canvas.queryByTestId('marketing-os-admin-card-models')).toBeNull();
  },
};

function people(rolesUnavailable = false): Story {
  const allowed = { allowed: true, reason: null };
  const roles: MarketingOsOrgRole[] = [
    {
      id: 'org_super_admin',
      name: 'Org Super Admin',
      scopeType: 'org',
      technical: true,
      badge: 'Technical',
      description: 'Manage technical settings and marketing work.',
      permissions: ['models.manage'],
      assignable: allowed,
    },
    {
      id: 'marketing_admin',
      name: 'Marketing Admin',
      scopeType: 'org',
      technical: false,
      badge: null,
      description: 'Manage marketing work across the foundation.',
      permissions: ['brand.manage'],
      assignable: allowed,
    },
    {
      id: 'website_manager',
      name: 'Website Manager',
      scopeType: 'site',
      technical: false,
      badge: 'Per site',
      description: 'Manage selected websites.',
      permissions: ['sites.edit'],
      assignable: allowed,
    },
  ];
  const members: MarketingOsOrgPerson[] = [
    {
      id: 'sam-example',
      displayName: 'Sam Example',
      email: 'sam@example.org',
      status: 'active',
      assignments: [{ roleId: 'org_super_admin', scope: { type: 'org' } }],
      lastActiveAt: '2026-11-24T12:00:00Z',
      isSelf: true,
      lockLastOrgSuperAdmin: true,
      actions: { editRoles: allowed, remove: { allowed: false, reason: 'last-org-super-admin' } },
    },
    {
      id: 'alex-example',
      displayName: 'Alex Example',
      email: 'alex@example.org',
      status: 'active',
      assignments: [{ roleId: 'website_manager', scope: { type: 'site', id: 'events' } }],
      lastActiveAt: '2026-11-20T12:00:00Z',
      isSelf: false,
      lockLastOrgSuperAdmin: false,
      actions: { editRoles: allowed, remove: allowed },
    },
  ];
  const unavailable = () => throwError(() => ({ status: 503 }));
  return {
    decorators: [
      page('admin/people', MarketingOsAdminPeopleComponent, () => ({
        ended$: NEVER,
        get: (path: string) => {
          if (path === '/admin/org/people') return of({ people: members });
          if (rolesUnavailable) return unavailable();
          return of({ roles, sites: [{ id: 'events', name: 'Community events and contributor workshops', url: 'https://events.example.org' }] });
        },
        put: unavailable,
        post: unavailable,
        failure: (_error: unknown, message: string) => ({ status: 503, message }),
      })),
    ],
  };
}

export const People: Story = people();
export const LastAdministrator: Story = {
  ...people(),
  play: async ({ canvasElement }) => {
    const edit = await within(canvasElement).findByTestId('marketing-os-people-edit-sam-example');
    await userEvent.click(within(edit).getByRole('button'));
    const drawer = await within(canvasElement.ownerDocument.body).findByTestId('marketing-os-edit-roles-drawer');
    const locked = within(drawer).getByTestId('marketing-os-role-option-org_super_admin');
    await expect(within(locked).getByRole('checkbox')).toBeDisabled();
    await expect(within(locked).getByRole('checkbox')).toBeChecked();
  },
};
export const RolesUnavailable: Story = {
  ...people(true),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId('marketing-os-people-roles-error')).toBeVisible();
    await expect(within(canvas.getByTestId('marketing-os-people-invite')).getByRole('button')).toBeDisabled();
    await expect(canvas.getByTestId('marketing-os-people-list')).toHaveTextContent('Alex Example');
  },
};

export const Email: Story = {
  decorators: [
    page('admin/email', MarketingOsAdminEmailComponent, () => {
      const email: MarketingOsEmailSettings = {
        smtpHost: 'relay.example.org',
        smtpPort: 587,
        fromAddress: 'events@example.org',
        credentialKeyId: null,
        enabled: false,
        notifyApprovals: true,
        notifyDigest: false,
        updatedAt: null,
      };
      return {
        get: () => of({ email }),
        put: () => of({}),
        post: () => of({ ok: false, detail: 'Email delivery is disabled in this sample.' }),
      };
    }),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const enable = await canvas.findByRole('checkbox', { name: 'Enable outgoing email notifications' });
    await expect(enable).not.toBeChecked();
    await userEvent.click(enable);
    await userEvent.click(canvas.getByRole('button', { name: 'Save email settings' }));
    await expect(await canvas.findByText('Email settings saved.')).toBeVisible();
    await expect(enable).toBeChecked();
  },
};
