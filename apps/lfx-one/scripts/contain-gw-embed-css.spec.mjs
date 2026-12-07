// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { ContainCssLimitError, containCss, NAME_PREFIX, SCOPE } from './lib/contain-gw-embed-css.mjs';

/**
 * The embed's stylesheet is authored for a page it owns outright. These assertions are what stops
 * it from redecorating LFX when it is dropped into one of our routes — each maps to a way the
 * unscoped sheet was observed to leak.
 */
describe('containCss', () => {
  it('scopes an ordinary rule to the embed containers', () => {
    const { css } = containCss('.card { color: red; }');

    expect(css).toContain(`:where(${SCOPE}) .card`);
  });

  it('remaps root-level selectors onto the containers rather than the host document', () => {
    const { css } = containCss(':root { --accent: blue; } html { font-size: 16px; } body { margin: 0; }');

    // The declarations survive — they just land on the embed's own containers.
    expect(css).toContain(`${SCOPE} {`);
    // Nothing may still target the host's root elements.
    expect(css).not.toMatch(/(^|})\s*(html|body|:root)\s*\{/);
  });

  it("reaches the Puck iframe's body, where block overlays are portalled", () => {
    // Puck portals each block's selection outline and action bar to the iframe's <body>, a sibling
    // of #frame-root rather than a descendant, so the scope needs that body as its own arm. It is
    // keyed on #frame-root precisely so it cannot match the host's body.
    expect(SCOPE).toContain('body:has(#frame-root)');

    const { css } = containCss(':root { --puck-color-azure-09: blue; } ._DraggableComponent-overlay { outline: 2px solid; }');

    expect(css).toContain('body:has(#frame-root)');
    // The token has to land on the scope too — the overlay reads it, and an outline colour that
    // resolves to an undefined custom property drops the whole declaration.
    expect(css).toMatch(/--puck-color-azure-09:\s*blue/);
  });

  it('scopes a bare universal reset so it cannot match the whole document', () => {
    const { css } = containCss('* { box-sizing: border-box; }');

    expect(css).toContain(`:where(${SCOPE}) *`);
    expect(css).not.toMatch(/(^|})\s*\*\s*\{/);
  });

  it('adds no specificity when scoping a universal reset, so the embed cascade is preserved', () => {
    // `:is()` takes the specificity of its most specific argument and SCOPE's arguments are IDs, so
    // a bare `SCOPE *` lands at (1,0,0) while every sibling rule — wrapped in `:where()` — keeps
    // its authored specificity. Tailwind preflight's `border: 0` would then outrank the `hr` rule
    // written to override it. This assertion used to pin the unwrapped form.
    const { css } = containCss('@layer base { *, ::before, ::after { border: 0 solid } hr { border-top-width: 1px } }');

    expect(css).toContain(`:where(${SCOPE}) *`);
    expect(css).toContain(`:where(${SCOPE}) ::before`);
    // Specifically: no universal reset carries a bare scope. Deliberately not a blanket "no bare
    // `:is(` anywhere" assertion — the ROOT_SELECTORS branch emits one on purpose, since a remapped
    // `:root` rule becomes a rule ON the container rather than a descendant of it.
    //
    // A substring rather than a regex, because the first attempt here was a regex that could never
    // match: `[^)]*` cannot cross the `)` closing `:has(#frame-root`, so it returned false even on
    // the pre-fix output it was written to catch. The wrapped form puts `)` immediately after the
    // scope where the bare form puts a space, so these two substrings separate them exactly.
    expect(css).not.toContain(`${SCOPE} *`);
    expect(css).not.toContain(`${SCOPE} ::before`);
  });

  it('renames keyframes and every reference to them', () => {
    const { css } = containCss('@keyframes enter { from { opacity: 0 } } .a { animation: enter 1s ease; }');

    expect(css).toContain(`@keyframes ${NAME_PREFIX}enter`);
    expect(css).toContain(`animation: ${NAME_PREFIX}enter 1s ease`);
    // A host animation of the same name must be left alone, which only holds if nothing
    // unprefixed survives.
    expect(css).not.toMatch(/@keyframes\s+enter\b/);
  });

  it('folds a compound root selector onto the scope rather than losing the rule', () => {
    // This assertion used to pin the opposite: `body.no-scroll` wrapped as `:where(SCOPE)
    // body.no-scroll`, which can never match, and the lib recorded it as a known limitation on the
    // basis that the embed shipped no such selectors. It ships five — including a Puck
    // drag-animation rule — so the rules were being dropped, not merely at risk.
    const { css } = containCss('body.no-scroll { overflow: hidden }');

    expect(css).toContain(`:where(${SCOPE}).no-scroll`);
  });

  it('cannot scope a rule to a host body that also contains the embed mount', () => {
    // #frame-root is Puck's preview frame, which CAN be configured to render without an iframe,
    // and the embed is an external dependency that moved three versions on this branch alone. If a
    // future release ever renders #frame-root into the host document, an unqualified
    // `body:has(#frame-root)` would match LFX's own body and apply every :root/html/body remap plus
    // the universal resets document-wide — the exact failure this transform exists to prevent.
    expect(SCOPE).toContain(':not(:has(#gw-embed-root))');

    const { css } = containCss(':root { --x: 1px }');

    // The body arm is present (so the real iframe is still covered) and qualified (so it cannot
    // match a document that hosts the embed mount).
    expect(css).toContain('body:has(#frame-root):not(:has(#gw-embed-root))');
    expect(css).not.toMatch(/body:has\(#frame-root\)(?!:not)/);
  });

  it('renames keyframes referenced through a Tailwind --animate-* custom property', () => {
    // Tailwind 4 — which the embed ships — does not put keyframe names in `animation` directly. It
    // defines `--animate-spin: spin 1s linear infinite` and writes `animation: var(--animate-spin)`.
    // Rewriting only the animation properties renamed the @keyframes and left the custom property
    // pointing at the old name, so every spinner in the embed silently stopped.
    const { css } = containCss('@keyframes spin { to { transform: rotate(360deg) } } :root { --animate-spin: spin 1s linear infinite; } .a { animation: var(--animate-spin); }');

    expect(css).toContain(`@keyframes ${NAME_PREFIX}spin`);
    expect(css).toContain(`--animate-spin: ${NAME_PREFIX}spin 1s linear infinite`);
  });

  it('leaves custom properties that are not --animate-* alone', () => {
    // A custom property can hold arbitrary text, so a blanket rewrite would corrupt any that
    // happened to contain a word matching a keyframe name — content strings and font stacks among
    // them. Only the --animate- prefix is treated as naming a keyframe.
    const { css } = containCss('@keyframes spin { to { opacity: 1 } } :root { --label: "spin"; --font: spin, sans-serif; }');

    expect(css).toContain('--label: "spin"');
    expect(css).toContain('--font: spin, sans-serif');
  });

  it('does not rewrite names that merely contain a keyframe name', () => {
    const { css } = containCss('@keyframes enter { from { opacity: 0 } } .a { animation-name: enter-from; }');

    expect(css).toContain('animation-name: enter-from');
  });

  it('treats keyframe names as literal identifiers, not patterns', () => {
    // The stylesheet comes from upstream, so a name is text to compare. `a.c` must not match `abc`.
    const { css } = containCss('@keyframes a.c { to { opacity: 1 } } .x { animation: abc 1s; }');

    expect(css).toContain('animation: abc 1s');
  });

  it('renames a reference to a keyframe name with non-ASCII characters', () => {
    const { css } = containCss('@keyframes fade-é { to { opacity: 1 } } .x { animation: fade-é 1s; }');

    expect(css).toContain(`animation: ${NAME_PREFIX}fade-é 1s`);
  });

  it('leaves a long declaration alone when keyframe names hold pattern syntax', () => {
    const subject = 'a'.repeat(10_000);
    const { css } = containCss(`@keyframes (a*)*b { to { opacity: 1 } } @keyframes a[ { } .x { animation: ${subject} 1s; }`);

    expect(css).toContain(`animation: ${subject} 1s`);
  });

  it('renames every reference when a sheet defines many keyframes', () => {
    const count = 2_000;
    const sheet = Array.from({ length: count }, (_, i) => `@keyframes k${i} { to { opacity: 1 } } .c${i} { animation: k${i} 1s, other 2s; }`).join('\n');

    const { css } = containCss(sheet);

    expect(css).toContain(`animation: ${NAME_PREFIX}k0 1s, other 2s`);
    expect(css).toContain(`animation: ${NAME_PREFIX}k${count - 1} 1s, other 2s`);
  });

  it('leaves keyframe steps alone', () => {
    const { css } = containCss('@keyframes spin { from { opacity: 0 } to { opacity: 1 } }');

    expect(css).toMatch(/\bfrom\s*\{/);
    expect(css).not.toContain(`:where(${SCOPE}) from`);
  });

  it("rebases rem against LFX's 14px root so sizes match the surrounding chrome", () => {
    const { css } = containCss('.a { padding: 1rem; margin: 0.5rem 2rem; }');

    expect(css).toContain('padding: 14px');
    expect(css).toContain('margin: 7px 28px');
  });

  it("renders the embed's text-sm at exactly LFX's text-sm", () => {
    // Both sides use Tailwind's 0.875rem for `sm`; LFX resolves it against a 14px root, so parity
    // means 12.25px here too. This is the assertion that would catch a silent baseline change.
    const { css } = containCss('.a { font-size: 0.875rem; }');

    expect(css).toContain('font-size: 12.25px');
  });

  it('rebases signed and fractional rem values', () => {
    const { css } = containCss('.a { margin: -0.5rem .5rem 1.25rem; }');

    expect(css).toContain('margin: -7px 7px 17.5px');
  });

  it('reads a long run of digits once when rem does not follow it', () => {
    const digits = '1'.repeat(200_000);
    const { css } = containCss(`.a { margin: 1rem ${digits}; }`);

    expect(css).toContain(`margin: 14px ${digits}`);
  });

  it('leaves rem inside strings and urls untouched', () => {
    const { css } = containCss('.a { content: "1rem"; background: url(a-1rem.png); }');

    expect(css).toContain('"1rem"');
    expect(css).toContain('a-1rem.png');
  });

  it('does not mistake a custom property ending in rem for a length', () => {
    const { css } = containCss('.a { width: var(--x-rem); }');

    expect(css).toContain('var(--x-rem)');
  });

  it('recurses into conditional groups and layers', () => {
    const { css } = containCss('@media (min-width: 40rem) { @layer utilities { .a { color: red } } }');

    expect(css).toContain(`:where(${SCOPE}) .a`);
    // Media query params resolve against the initial font size, not the host root, so they are
    // deliberately left in rem.
    expect(css).toContain('(min-width: 40rem)');
  });

  it('passes @font-face through without a selector prefix', () => {
    const { css } = containCss('@font-face { font-family: Inter; src: url(i.woff2); }');

    expect(css).toContain('@font-face');
    expect(css).not.toContain(`:where(${SCOPE}) @font-face`);
  });

  it('drops @import so no unscoped stylesheet is fetched at runtime', () => {
    const { css, stats } = containCss('@import "https://example.test/x.css"; .a { color: red }');

    expect(css).not.toContain('@import');
    expect(stats.dropped).toBe(1);
  });

  it('re-anchors a selector that was qualified by a root element', () => {
    const { css } = containCss('html .dark .card { color: red }');

    expect(css).toContain(`:where(${SCOPE}) .dark .card`);
  });

  describe('compound root selectors', () => {
    // These qualify the root element itself rather than describing a descendant, so the root token
    // is REPLACED by the scope with its qualifiers still attached — not stripped, which would turn
    // a compound into a descendant match, and not left alone, which is what used to happen and
    // produced `:where(SCOPE) html.dark`: unmatchable, because no <html> exists inside the scope.
    // The shapes that matter, because folding takes them from unmatchable to live: each qualifies a
    // container the embed really has — the Puck preview iframe's `<body>` (SCOPE's fourth arm), and
    // a container that really does contain `.radix-themes`. Two cases here cover three of the five
    // selectors the real stylesheet ships, since both Radix theme rules share one shape.
    it.each([
      ['a functional pseudo-class', ':root:where(:has(.radix-themes)) { --x: 1px }', `:where(${SCOPE}):where(:has(.radix-themes))`],
      ['a qualifier plus a descendant', 'body:has(.dz:empty) [data-puck-overlay] { outline: 0 }', `:where(${SCOPE}):has(.dz:empty) [data-puck-overlay]`],
    ])('folds %s onto the scope, where it can now match', (_label, input, expected) => {
      expect(containCss(input).css).toContain(expected);
    });

    // Correct shape, but be precise about what it buys: no scope container carries `.dark` or
    // `.is-monochrome` today — those land on the real `<html>`/`<body>`, never in scope — so these
    // fold to a well-formed selector that still matches nothing. Not a regression (unfolded they
    // matched nothing either), and dark mode is out of scope for the embed. Asserted separately so
    // the suite does not imply all five folded selectors became live.
    it.each([
      ['a class on the root', 'html.dark { color: white }', `:where(${SCOPE}).dark`],
      ['a class with a pseudo-element', 'body.is-monochrome:before { content: "" }', `:where(${SCOPE}).is-monochrome:before`],
    ])('folds %s to a well-formed selector, inert until a container carries the class', (_label, input, expected) => {
      expect(containCss(input).css).toContain(expected);
    });

    it('reports what it folded, so the count is visible in the build log', () => {
      const { compoundRootSelectors } = containCss('html.dark { color: white } body.x { margin: 0 }');

      expect(compoundRootSelectors).toEqual(['html.dark', 'body.x']);
    });

    it('leaves an identifier that merely starts with a root token alone', () => {
      // `body-wrapper` is a class, not the root element with a qualifier. Folding it would silently
      // retarget the rule at the embed container.
      const { css, compoundRootSelectors } = containCss('.body-wrapper .card { color: red } bodyfoo { color: blue }');

      expect(compoundRootSelectors).toEqual([]);
      expect(css).toContain(`:where(${SCOPE}) .body-wrapper .card`);
      expect(css).toContain(`:where(${SCOPE}) bodyfoo`);
    });

    it('still produces no rule that can escape the scope', () => {
      // The whole point of the transform. A fold that emitted a bare `html.dark` would restyle the
      // host document the moment the stylesheet loaded.
      const { css } = containCss('html.dark { color: white } body.is-monochrome:before { content: "" }');

      expect(css).not.toMatch(/(^|})\s*(html|body|:root)[.:[]/);
    });
  });

  it('scopes up to maxSelectors selectors and refuses a sheet with more', () => {
    const sheet = '.a, .b { color: red } .c { color: blue }';

    expect(containCss(sheet, { maxSelectors: 3 }).stats.rules).toBe(2);
    expect(() => containCss(sheet, { maxSelectors: 2 })).toThrow(ContainCssLimitError);
  });

  it('does not count keyframe steps or @font-face toward maxSelectors', () => {
    const sheet = '@keyframes k { from { opacity: 0 } to { opacity: 1 } } @font-face { font-family: x } .a { color: red }';

    expect(containCss(sheet, { maxSelectors: 1 }).stats.rules).toBe(1);
  });

  it('accepts up to maxStatements braces and semicolons and refuses more before parsing', () => {
    const sheet = '.a { color: red; } .b { color: blue; }';

    expect(containCss(sheet, { maxStatements: 4 }).stats.rules).toBe(2);
    expect(() => containCss(sheet, { maxStatements: 3 })).toThrow(ContainCssLimitError);
  });

  it('counts comments toward maxStatements, since each one becomes a node', () => {
    expect(() => containCss(`${'/**/'.repeat(5)}.a {}`, { maxStatements: 3 })).toThrow(ContainCssLimitError);
  });

  it('checks maxStatements before parsing, so a sheet over it is refused even when malformed', () => {
    expect(() => containCss('.a { color: red; ;', { maxStatements: 2 })).toThrow(ContainCssLimitError);
  });

  it('is idempotent, so re-running the build step cannot double-scope', () => {
    const once = containCss('.card { color: red }').css;
    const twice = containCss(once).css;

    expect(twice).toBe(once);
  });
});
