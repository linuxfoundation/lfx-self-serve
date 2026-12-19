// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// package.json declares "sideEffects": false, so the build may drop what a shared file does when imported (#7522).
// See docs/architecture/shared/package-architecture.md § "Shared files have no import-time side effects".
const SRC_DIR = __dirname;
const GLOBAL_ROOTS = new Set(['globalThis', 'window', 'self']);
const MAY_HAVE_SIDE_EFFECT = /\b(globalThis|window|self)\b|import\s*['"]/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(path);
    }
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

/** The identifier a property or element access chain starts from (`globalThis` for `globalThis['a'].b`). */
function accessRoot(node: ts.Expression): ts.Expression {
  let current = node;
  while (ts.isPropertyAccessExpression(current) || ts.isElementAccessExpression(current) || ts.isParenthesizedExpression(current)) {
    current = current.expression;
  }
  return current;
}

/** Code that runs only when called, so it is not an import-time effect. */
function isDeferred(node: ts.Node): boolean {
  return ts.isFunctionLike(node) || ts.isClassLike(node);
}

/**
 * Lines of `source` that do something when the module is imported: a bare `import 'x'`, or an assignment to a
 * property of `globalThis`, `window` or `self` anywhere outside a function or class body, conditionals and blocks
 * included. Syntax-aware, so computed keys (`globalThis['x'] = …`) and indented writes count, and a write inside a
 * function body does not.
 */
function importTimeSideEffects(source: string, fileName = 'file.ts'): string[] {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const report = (node: ts.Node): void => {
    const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
    found.push(`${line + 1}: ${node.getText(file).split('\n')[0].trim()}`);
  };
  const visit = (node: ts.Node): void => {
    if (isDeferred(node)) {
      return;
    }
    if (ts.isImportDeclaration(node) && !node.importClause) {
      report(node);
    }
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      node.operatorToken.kind <= ts.SyntaxKind.LastAssignment &&
      node.left !== accessRoot(node.left)
    ) {
      const root = accessRoot(node.left);
      if (ts.isIdentifier(root) && GLOBAL_ROOTS.has(root.text)) {
        report(node);
      }
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(file, visit);
  return found;
}

describe('importTimeSideEffects', () => {
  it('flags bare imports and global writes, computed and nested in module-level control flow', () => {
    const source = [
      "import 'polyfill';",
      'globalThis.a = 1;',
      "globalThis['lfxFormatters'] = {};",
      'if (typeof window !== "undefined") {',
      '  window.lfxFormatters = {};',
      '}',
      'self.count += 1;',
    ].join('\n');

    expect(importTimeSideEffects(source).map((entry) => entry.split(':')[0])).toEqual(['1', '2', '3', '5', '7']);
  });

  it('ignores typed imports, reads, and writes deferred into function or class bodies', () => {
    const source = [
      "import { a } from 'a';",
      "import type { B } from 'b';",
      'const flag = globalThis.flag;',
      'export function install(): void {',
      '  window.lfxFormatters = {};',
      '}',
      'export const later = () => { globalThis["x"] = 1; };',
      'export class Holder { set(): void { self.value = 1; } }',
    ].join('\n');

    expect(importTimeSideEffects(source)).toEqual([]);
  });
});

describe('packages/shared/src', () => {
  it('has no bare imports or import-time global writes', () => {
    const offenders = sourceFiles(SRC_DIR).flatMap((file) => {
      const source = readFileSync(file, 'utf8');
      // Parse only files that could offend; most shared files name neither a global nor a bare import.
      return MAY_HAVE_SIDE_EFFECT.test(source) ? importTimeSideEffects(source, file).map((entry) => `${relative(SRC_DIR, file)}:${entry}`) : [];
    });

    expect(offenders).toEqual([]);
  });
});
