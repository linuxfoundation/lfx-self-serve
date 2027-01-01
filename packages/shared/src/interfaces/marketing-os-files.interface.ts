// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** Private metadata. Objects can be downloaded only by ID under the current project and account. */
export interface MarketingOsPrivateFile {
  id: string;
  name: string;
  sizeBytes: number;
  source: 'upload' | 'generated';
  contentType: string;
  createdAt: string;
}

export interface MarketingOsFileList {
  files: MarketingOsPrivateFile[];
  canUpload: boolean;
}

export interface MarketingOsFileText {
  parts: { index: number; title?: string; text: string }[];
  truncated: boolean;
}

export interface MarketingOsConversationFiles {
  items: (
    | { kind: 'artifact'; title: string; artifact: { artifactId: string } }
    | { kind: 'file'; createdAt: string; file: { attachmentId: string; name: string; producer: 'bot' | 'person'; mimeType: string; sizeBytes: number } }
  )[];
  nextCursor: string | null;
}
