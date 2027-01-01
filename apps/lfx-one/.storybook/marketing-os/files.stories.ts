// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideLocationMocks } from '@angular/common/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { MarketingOsFilesComponent } from '@modules/marketing-os/components/marketing-os-files/marketing-os-files.component';
import { MarketingOsService } from '@services/marketing-os.service';
import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular';
import { NEVER, of, throwError } from 'rxjs';
import { expect, userEvent, within } from 'storybook/test';

type Scene = 'ready' | 'empty' | 'loading' | 'retry' | 'unavailable';

const meta: Meta<MarketingOsFilesComponent> = {
  title: 'Marketing OS/Files',
  component: MarketingOsFilesComponent,
  parameters: {
    docs: {
      description: { component: 'Private files with in-memory examples. Preview, search and retry run in this canvas. Download saves example text locally.' },
    },
  },
};
export default meta;
type Story = StoryObj<MarketingOsFilesComponent>;

function fixture(scene: Scene) {
  let fail = scene === 'retry';
  const text = 'Invitation draft for first-time contributors.\nJoin the working session and meet your project maintainers.';
  const files = [
    {
      id: '7dd855ee-9d4d-43cc-8b21-00b7ca12182d',
      name: 'Community forum invitation for first-time attendees and returning contributors — approved language.md',
      sizeBytes: text.length,
      createdAt: '2026-12-30T00:00:00Z',
      source: 'generated',
      contentType: 'text/markdown',
    },
    {
      id: 'f7406b58-1999-417b-bc2d-7c8b6ce10db7',
      name: 'Forum notes.txt',
      sizeBytes: text.length,
      createdAt: '2026-12-29T00:00:00Z',
      source: 'upload',
      contentType: 'text/plain',
    },
  ];
  return {
    session: signal({ role: 'viewer', features: { files: scene !== 'unavailable', brand: true } }),
    generation: signal(1),
    get: (path: string) => {
      if (scene === 'loading') return NEVER;
      if (fail) {
        fail = false;
        return throwError(() => new Error('Example read failure'));
      }
      if (path.endsWith('/text')) return of({ parts: [{ index: 1, text }], truncated: false });
      return of({ files: scene === 'empty' ? [] : files, canUpload: false });
    },
    downloadFile: () => of(new Blob([text], { type: 'text/plain' })),
  };
}

function files(scene: Scene): Story {
  return {
    decorators: [
      applicationConfig({ providers: [provideRouter([]), provideLocationMocks(), { provide: MarketingOsService, useFactory: () => fixture(scene) }] }),
    ],
  };
}

export const PrivateFiles: Story = files('ready');
export const Empty: Story = files('empty');
export const Loading: Story = files('loading');
export const Unavailable: Story = files('unavailable');
export const Retry: Story = files('retry');

export const FindAndPreview: Story = {
  ...files('ready'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(await canvas.findByRole('searchbox', { name: 'Find a file' }), 'notes');
    await expect(canvas.queryByText(/approved language.md/)).toBeNull();
    await userEvent.click(await canvas.findByRole('button', { name: 'Preview Forum notes.txt' }));
    await expect(await canvas.findByTestId('mos-file-text')).toHaveTextContent('meet your project maintainers');
  },
};
