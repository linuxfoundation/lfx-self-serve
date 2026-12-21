// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** What a pilot response carries, which decides the content types and headers the proxy lets through. */
export type MarketingOsPilotKind = 'page' | 'asset' | 'api' | 'brief';

/** One allowed browser request, resolved to the upstream path below `/projects/{uid}/marketing-os/site-health`. */
export interface MarketingOsPilotOperation {
  kind: MarketingOsPilotKind;
  method: 'GET' | 'POST';
  /** Upstream suffix, rebuilt from validated segments. Never the raw browser path. */
  suffix: string;
}

/** The parts of a Marketing OS response the proxy relays. */
export interface MarketingOsPilotResponse {
  status: number;
  contentType: string;
  body: Buffer;
}

/** The only error shape the frame reads. */
export interface MarketingOsPilotError {
  code: string;
  message?: string;
}

/** What the host page shows. Only `ready` mounts the frame. */
export type MarketingOsPilotAccess = 'checking' | 'ready' | 'other-project' | 'signed-out' | 'denied' | 'unavailable';
