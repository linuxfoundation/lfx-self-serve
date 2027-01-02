// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MARKETING_OS_NATIVE_FLAG, MKTG_OS_AGENTS_ENABLED_FLAG } from '@lfx-one/shared/constants';
import { expect, test } from '@playwright/test';

import { skipWhenAuthMissing } from './helpers/auth.helper';
import { DOCUMENT_PROJECT, setupDocuments } from './helpers/mktg-os-documents.helper';
import { pinMktgOsFlags } from './helpers/mktg-os-flags.helper';

// Use the existing synthetic project shell. No website reads, model calls or draft writes.
for (const canManage of [true, false]) {
  test(`empty native Brand Book, Inbox and Plans for a ${canManage ? 'manager' : 'reader'}`, async ({ page }) => {
    skipWhenAuthMissing();
    await pinMktgOsFlags(page, { [MARKETING_OS_NATIVE_FLAG]: true, [MKTG_OS_AGENTS_ENABLED_FLAG]: false });
    await page.route('**/api/marketing-os/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      const headers = { 'MOS-Account': 'example-account' };
      if (route.request().method() !== 'GET') return route.abort();
      if (path.endsWith('/session')) {
        return route.fulfill({
          headers,
          json: {
            project: DOCUMENT_PROJECT,
            foundation: { id: 'tlf', name: 'Example' },
            person: { id: 'example' },
            role: canManage ? 'admin' : 'viewer',
            features: { brand: true, approvals: true, plans: true },
          },
        });
      }
      if (path.endsWith('/plans')) return route.fulfill({ headers, json: { canCreate: canManage, plans: [] } });
      if (path.endsWith('/approvals')) return route.fulfill({ headers, json: { approvals: [] } });
      if (path.endsWith('/brand-book')) {
        return route.fulfill({
          headers,
          json: {
            foundationName: 'Example',
            current: null,
            revisions: [],
            privateDraft: null,
            canManage,
            canGenerateFromWebsite: true,
            draftModel: { provider: 'openrouter', models: ['example/model'] },
          },
        });
      }
      return route.fulfill({ status: 404, json: {} });
    });
    await setupDocuments(page, { writer: canManage });
    const visit = (path: string) =>
      page.evaluate((url) => {
        history.pushState({}, '', url);
        dispatchEvent(new PopStateEvent('popstate'));
      }, `/project/marketing-os/${path}?project=${DOCUMENT_PROJECT.slug}`);
    await visit('spaces/brand-manager');
    await expect(page.getByTestId('marketing-os-brand-empty')).toContainText('No Brand Book yet');
    const action = page.getByTestId('marketing-os-brand-create-website');
    if (canManage) {
      await action.getByRole('button').click();
      await expect(page.getByTestId('marketing-os-website-url').locator('input')).toBeVisible();
    } else {
      await expect(action).toHaveCount(0);
    }
    await visit('approvals');
    await expect(page.getByTestId('marketing-os-approvals-empty')).toContainText('Nothing to review');
    await visit('plans');
    await expect(page.getByTestId('plans-empty')).toContainText(canManage ? 'No plans yet' : 'No plans have been shared with you yet');
    await expect(page.getByTestId('plans-new')).toHaveCount(canManage ? 1 : 0);
  });
}
