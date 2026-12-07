// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { lfxColors, MEMBER_360_MAX_TRACKER_COLUMNS, MEMBER_360_MAX_TRACKER_ROWS, MEMBER_360_TIER_TONES } from '@lfx-one/shared/constants';

/** Server-only spreadsheet presentation; no client or contract dependency. */
export const MEMBER_360_WORKBOOK_FORMATS = {
  integer: '0',
  score: '0.0',
  currency: '"$"#,##0',
  date: 'yyyy-mm-dd',
  contacts: '[=1]0" (single-threaded)";0',
  delta: '+0.0;-0.0;0.0',
} as const;
export const MEMBER_360_SUMMARY_WIDTHS = [28, 14, 14, 18, 14, 14];
export const MEMBER_360_SUMMARY_TIER_HEADER_ROW = 7;
/** The Summary is a one-page QBR view: it lists this many watchlist members, and Member Ranking holds the rest. */
export const MEMBER_360_SUMMARY_WATCHLIST_ROWS = 15;
export const MEMBER_360_WORKBOOK_TIER_FILLS = {
  Champion: lfxColors[MEMBER_360_TIER_TONES.Champion][100],
  Engaged: lfxColors[MEMBER_360_TIER_TONES.Engaged][50],
  Passive: lfxColors[MEMBER_360_TIER_TONES.Passive][50],
  'At Risk': lfxColors[MEMBER_360_TIER_TONES['At Risk']][50],
  Dormant: lfxColors[MEMBER_360_TIER_TONES.Dormant][100],
} as const;
export const MEMBER_360_WORKBOOK_COLORS = {
  heat: [lfxColors.red[500], lfxColors.amber[400], lfxColors.emerald[600]],
  red: { fill: lfxColors.red[50], text: lfxColors.red[800] },
  amber: { fill: lfxColors.amber[50], text: lfxColors.amber[800] },
  emerald: { fill: lfxColors.emerald[50], text: lfxColors.emerald[800] },
} as const;
export const MEMBER_360_CHART_NAMESPACES = {
  chart: 'http://schemas.openxmlformats.org/drawingml/2006/chart',
  drawing: 'http://schemas.openxmlformats.org/drawingml/2006/main',
  spreadsheetDrawing: 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing',
  relationships: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  packageRelationships: 'http://schemas.openxmlformats.org/package/2006/relationships',
} as const;

/**
 * ExcelJS options for reading an uploaded tracker, which needs only cell values, so the listed
 * worksheet parts are not loaded. ExcelJS reads `maxRows` (row elements per sheet) and `maxCols`
 * (cells per row) although its types omit them; a sheet past either stops parsing there.
 */
export const MEMBER_360_TRACKER_XLSX_READ_OPTIONS = {
  ignoreNodes: ['cols', 'dataValidations', 'mergeCells'],
  maxRows: MEMBER_360_MAX_TRACKER_ROWS + 1,
  maxCols: MEMBER_360_MAX_TRACKER_COLUMNS,
};

/** The workbook part ExcelJS reads defined names from, matched after it strips one leading slash. */
export const MEMBER_360_TRACKER_WORKBOOK_PART = 'xl/workbook.xml';

/** Worksheet part names, matched the way ExcelJS matches them. */
export const MEMBER_360_TRACKER_WORKSHEET_PART = /xl\/worksheets\/sheet\d+\.xml/;

/** A merged range in a worksheet part. */
export const MEMBER_360_TRACKER_MERGE_CELL_TAG = /<mergeCell[\s/>]/;

/** Opening and closing `<definedNames>` tags, renamed before load (see `parseMember360Xlsx`). */
export const MEMBER_360_TRACKER_DEFINED_NAMES_TAG = /<(\/?)definedNames(?=[\s/>])/g;
