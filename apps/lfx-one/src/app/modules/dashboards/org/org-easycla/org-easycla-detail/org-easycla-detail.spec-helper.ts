// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

// CLA-Group-shaped, because both the signed-row lookup and the preview-selection gate match
// canonically — the producer emits one id hyphenated or compact, in either case. A readable
// stand-in that is not UUID-shaped canonicalises to nothing, so it would silently take the
// never-matches path through every case below.
export const GROUP_ID = '7c1a9000-0000-4000-8000-000000000001';

export const ELSEWHERE_GROUP_ID = '7c1a9000-0000-4000-8000-000000000002';
