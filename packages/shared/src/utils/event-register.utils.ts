// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { lfxColors } from '../constants/colors.constants';
import { EVENT_REGISTER_CONFIRMATION_VISIBLE_CHARS, EVENT_REGISTER_HEADER_MIN_CONTRAST } from '../constants/event-service-registration.constants';
import { shareKitContrastRatio } from './share-kit.utils';

/** The confirmation number with everything but its last characters hidden. A number that short is hidden whole. */
export function maskConfirmationNumber(value: string): string {
  const visible = value.length > EVENT_REGISTER_CONFIRMATION_VISIBLE_CHARS ? value.slice(-EVENT_REGISTER_CONFIRMATION_VISIBLE_CHARS) : '';
  return '•'.repeat(value.length - visible.length) + visible;
}

/** The event's name with its year, which most names already carry. */
export function withEventYear(name: string, start: string | undefined): string {
  const year = start ? new Date(start).getUTCFullYear() : NaN;
  if (!name || Number.isNaN(year) || /\b20\d\d\b/.test(name)) return name;
  return `${name} ${year}`;
}

/** The event's colour when white text reads on it, else null so the page keeps its own. */
export function readableEventColor(color: string | undefined): string | null {
  return color && shareKitContrastRatio(lfxColors.white, color) >= EVENT_REGISTER_HEADER_MIN_CONTRAST ? color : null;
}
