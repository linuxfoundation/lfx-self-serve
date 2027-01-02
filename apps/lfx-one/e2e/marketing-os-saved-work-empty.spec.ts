// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MARKETING_OS_NATIVE_FLAG, MKTG_OS_AGENTS_ENABLED_FLAG } from '@lfx-one/shared/constants';
import type { MarketingOsPresentationList } from '@lfx-one/shared/interfaces';
import { expect, test } from '@playwright/test';

import { skipWhenAuthMissing } from './helpers/auth.helper';
import { DOCUMENT_PROJECT, setupDocuments } from './helpers/mktg-os-documents.helper';
import { pinMktgOsFlags } from './helpers/mktg-os-flags.helper';

test('a project with no saved work or events offers ordinary chat', async ({ page }) => {
  skipWhenAuthMissing();
  await pinMktgOsFlags(page, { [MARKETING_OS_NATIVE_FLAG]: true, [MKTG_OS_AGENTS_ENABLED_FLAG]: false });
  const replies: Record<string, unknown> = {
    '/session': {
      project: DOCUMENT_PROJECT,
      foundation: { id: 'tlf', name: 'Example' },
      person: { id: 'example' },
      role: 'marketing_admin',
      features: { files: true, documents: true, creativeWork: true, brandDecks: true, askPane: true, journeys: true },
    },
    '/files': { files: [], canUpload: false },
    '/artifacts': { artifacts: [], nextCursor: null },
    '/creative-work': { work: [], more: false, unavailable: [] } satisfies MarketingOsPresentationList,
    '/chat/info': { agents: { 'general-assistant': { name: 'CMO Agent' } } },
    '/chat/threads': { threadId: 'empty-check' },
    '/chat/conversations': { conversations: [] },
    '/chat/disclosure': { outside: false, filesOutside: false },
    '/journeys': { events: [] },
  };
  await page.route('**/api/marketing-os/**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const endpoint = Object.keys(replies).find((key) => path.endsWith(key));
    const method = endpoint === '/chat/threads' ? 'POST' : 'GET';
    if (!endpoint || method !== request.method()) return route.abort();
    return route.fulfill({ headers: { 'MOS-Account': 'example-account' }, json: replies[endpoint] });
  });
  await setupDocuments(page, { writer: true });
  const visit = (path: string) =>
    page.evaluate((url) => {
      history.pushState({}, '', url);
      dispatchEvent(new PopStateEvent('popstate'));
    }, `/project/marketing-os/${path}?project=${DOCUMENT_PROJECT.slug}`);
  await visit('files');
  await expect(page.getByTestId('marketing-os-files-empty')).toContainText('No files yet');
  await visit('artifacts');
  await expect(page.getByTestId('marketing-os-documents')).toContainText('Your saved documents will appear here.');
  await expect(page.getByTestId('marketing-os-presentations')).toContainText('No presentations in your recent work.');
  await visit('chat');
  await page.getByRole('button', { name: 'Add event' }).click();
  await expect(page.getByText('No events available for this project.')).toBeVisible();
  await expect(page.getByTestId('marketing-os-event-select')).toHaveCount(0);
  await expect(page.getByRole('textbox')).toBeEditable();
});
