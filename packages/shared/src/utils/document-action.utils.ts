// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT_PRIMARY_ACTIONS } from '../constants/documents.constants';
import { DocumentPrimaryAction, MyDocumentItem } from '../interfaces/my-document.interface';

/**
 * The first action of a document row's menu, in the order the documents table's own action button picks it.
 * Null when the row has nothing to open or download.
 */
export function getDocumentPrimaryAction(doc: MyDocumentItem): DocumentPrimaryAction | null {
  const pick = (key: keyof typeof DOCUMENT_PRIMARY_ACTIONS, disabled = false): DocumentPrimaryAction => ({ ...DOCUMENT_PRIMARY_ACTIONS[key], disabled });
  if (doc.isFolder) return pick('folder');
  if (doc.source === 'file' && doc.attachmentUid) return pick('download');
  if (doc.source === 'link' && doc.url) return pick('link');
  if (doc.source === 'recording' && doc.url) return pick('recording');
  if (doc.source === 'summary') return pick('preview', !doc.summaryContent);
  if (doc.source === 'transcript' && doc.url) return pick('open');
  if (doc.downloadUrl) return pick('download');
  if (doc.url) return doc.source === 'committee' || doc.documentKind === 'link' ? pick('link') : pick('download');
  return null;
}
