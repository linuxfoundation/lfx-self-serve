// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { provideLocationMocks } from '@angular/common/testing';
import { Component, inject, InjectionToken, signal } from '@angular/core';
import { provideRouter, Router, RouterOutlet, withDisabledInitialNavigation } from '@angular/router';
import type { MarketingOsArtifact } from '@lfx-one/shared/interfaces';
import { MarketingOsArtifactsComponent } from '@modules/marketing-os/components/marketing-os-artifacts/marketing-os-artifacts.component';
import { MarketingOsArtifactsService } from '@services/marketing-os-artifacts.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular';
import { NEVER, of, throwError } from 'rxjs';
import { expect, fireEvent, userEvent, within } from 'storybook/test';

import type {} from '../../src/types/window';

const startPath = new InjectionToken<string>('Artifact story path');
const documentId = 'sample-document-001';
const deckId = '00000000-0000-4000-8000-000000000001';
type Scene = 'ready' | 'loading' | 'partial' | 'empty' | 'reader' | 'conflict' | 'deckOnly';

@Component({
  selector: 'lfx-artifacts-story',
  imports: [RouterOutlet],
  template: '<main class="@container p-[16px]"><router-outlet /></main>',
})
class ArtifactsStoryComponent {
  public constructor() {
    void inject(Router).navigateByUrl(inject(startPath));
  }
}

function fixtures(scene: Scene) {
  let document: MarketingOsArtifact = {
    kind: 'document',
    id: documentId,
    number: 3,
    canEdit: scene !== 'reader',
    title: 'Contributor summit volunteer briefing and workshop schedule for first-time maintainers and community organizers',
    markdown:
      '## Workshop schedule\n\n**9 am** Welcome and introductions\n\n- Meet your facilitator\n- Choose a discussion table\n\n![External image](https://example.org/image)\n\n<iframe>Embedded content</iframe>',
  };
  let deck: MarketingOsArtifact = {
    kind: 'deck',
    id: deckId,
    number: 2,
    title: 'Contributor summit',
    canEdit: true,
    outline: {
      audience: 'Maintainers',
      slides: [
        { heading: 'Contributor summit', takeaway: 'A hands-on introduction to the project', points: [] },
        { heading: 'Your first contribution', layout: 'steps', points: ['Join the discussion', 'Choose a starter issue', 'Share your first change'] },
        {
          heading: 'Schedule',
          points: [],
          layout: 'table',
          table: {
            columns: ['Time', 'Session', 'Room'],
            rows: [
              ['9 am', 'Welcome', 'Hall A'],
              ['10 am', 'Workshop', 'Studio B'],
            ],
          },
        },
        {
          heading: 'From the community',
          points: [],
          layout: 'quote',
          quote: { text: 'The workshop helped me submit my first change.', by: 'Workshop participant' },
        },
      ],
    },
  };
  let partial = scene === 'partial';
  let conflict = scene === 'conflict';
  return {
    documents: () => scene !== 'deckOnly',
    listPresentations: () => scene !== 'reader' && scene !== 'deckOnly',
    presentations: () => scene !== 'reader',
    documentsPage: () => of({ artifacts: scene === 'empty' ? [] : [{ ...document, currentVersion: document.number }], nextCursor: null }),
    decks: () => {
      if (partial) {
        partial = false;
        return throwError(() => new Error('Unavailable'));
      }
      return of({ work: scene === 'empty' ? [] : [{ ...deck, revision: deck.number }], more: false });
    },
    open: (kind: string) => {
      if (scene === 'loading') return NEVER;
      return of(kind === 'document' ? document : deck);
    },
    save: (item: MarketingOsArtifact) => {
      if (conflict) {
        conflict = false;
        document = { ...document, kind: 'document', number: 4, markdown: 'A newer version was saved in another tab.' };
        return throwError(() => new HttpErrorResponse({ status: 412 }));
      }
      if (item.kind === 'document') {
        document = { ...item, number: item.number + 1 };
        return of(document);
      }
      deck = { ...item, number: item.number + 1, title: item.outline.slides[0].heading };
      return of(deck);
    },
  };
}

const meta: Meta<ArtifactsStoryComponent> = {
  title: 'Marketing OS/Artifacts',
  component: ArtifactsStoryComponent,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '760px' } } },
};
export default meta;
type Story = StoryObj<ArtifactsStoryComponent>;

function canvas(path: string, scene: Scene = 'ready'): Story {
  const detail = { component: MarketingOsArtifactsComponent, canDeactivate: [(component: MarketingOsArtifactsComponent) => component.canLeave()] };
  return {
    decorators: [
      applicationConfig({
        providers: [
          provideRouter(
            [
              { path: 'artifacts', component: MarketingOsArtifactsComponent },
              { path: 'artifacts/:artifactId', ...detail },
              { path: 'presentations/:deckId', ...detail },
            ],
            withDisabledInitialNavigation()
          ),
          provideLocationMocks(),
          { provide: startPath, useValue: path },
          { provide: MarketingOsService, useFactory: () => ({ status: signal('ready'), ended$: NEVER }) },
          { provide: MarketingOsArtifactsService, useFactory: () => fixtures(scene) },
        ],
      }),
    ],
  };
}

export const Library = canvas('/artifacts');
export const Empty = canvas('/artifacts', 'empty');
export const PartialFailure = canvas('/artifacts', 'partial');
export const Loading = canvas('/artifacts/' + documentId, 'loading');
export const ViewOnly = canvas('/artifacts/' + documentId, 'reader');
export const DocumentPreview = canvas('/artifacts/' + documentId);
export const Presentation = canvas('/presentations/' + deckId);
export const PresentationWithoutCollection = canvas('/presentations/' + deckId, 'deckOnly');
export const EditSlide: Story = {
  ...Presentation,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('button', { name: 'Next' }));
    await userEvent.click(view.getByRole('button', { name: 'Edit' }));
    const field = view.getByRole('textbox', { name: /Slide heading/ });
    fireEvent.input(field, { target: { value: 'Make your first contribution' } });
    await userEvent.click(view.getByRole('button', { name: 'Save new version' }));
    await expect(await view.findByText(/Version 3.*Saved/)).toBeVisible();
  },
};
export const StaleDocument: Story = {
  ...canvas('/artifacts/' + documentId, 'conflict'),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('button', { name: 'Edit' }));
    const field = view.getByRole('textbox');
    fireEvent.input(field, { target: { value: 'Meet in the lobby at 8:45 am.' } });
    await userEvent.click(view.getByRole('button', { name: 'Save new version' }));
    await expect(await view.findByRole('alert')).toBeVisible();
    await expect(field).toHaveValue('Meet in the lobby at 8:45 am.');
  },
};
