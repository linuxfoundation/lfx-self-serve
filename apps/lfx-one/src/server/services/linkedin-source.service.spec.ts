// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LINKEDIN_FILE_TYPES_LABEL } from '@lfx-one/shared/constants';
const fetch = vi.hoisted(() => vi.fn());
const warning = vi.hoisted(() => vi.fn());
const debug = vi.hoisted(() => vi.fn());
const username = vi.hoisted(() => vi.fn<() => string | null>(() => null));
vi.mock('./logger.service', () => ({ logger: { warning, debug } }));
vi.mock('../helpers/url-validation', () => ({ fetchSafeUrl: fetch }));
vi.mock('../utils/auth-helper', () => ({ getEffectiveUsername: username }));
import type { Request } from 'express';

import { MktgDocumentReadGate } from '../helpers/mktg-document-read-gate.helper';
import { LinkedinSourceService } from './linkedin-source.service';

describe('LinkedIn source ingestion', () => {
  beforeEach(() => vi.clearAllMocks());
  it('passes pasted content, refusing blank and oversize inputs', async () => {
    const source = new LinkedinSourceService();
    expect(await source.ingest({ content_source: 'text', content_text: ' Pasted source ' })).toEqual({ content_source: 'text', content_text: 'Pasted source' });
    for (const text of ['', ' ', 'x'.repeat(1048577), '\0bad']) await expect(source.ingest({ content_source: 'text', content_text: text })).rejects.toThrow();
  });
  it('decodes a UTF-8 file server-side and extracts HTML without scripts', async () => {
    const result = await new LinkedinSourceService().ingest({
      content_source: 'file',
      content_file_name: 'release.html',
      content_file_base64: Buffer.from('<h1>Release</h1><script>bad()</script><p>New &amp; useful</p>').toString('base64'),
    });
    expect(result.content_text).toBe('Release\n\nNew & useful');
    expect(result.content_file_name).toBe('release.html');
  });
  it('preserves minified table cells, rows and additional block boundaries', async () => {
    const html =
      '<table><tr><th>Downloads</th><td>100</td></tr><tr><th>Contributors</th><td>20</td></tr></table><h4>Heading</h4><ul><li>First</li></ul><ol><li>Second</li></ol><blockquote>Quote</blockquote><pre>Code</pre><h5>More</h5><h6>Last</h6>';
    const result = await new LinkedinSourceService().ingest({
      content_source: 'file',
      content_file_name: 'table.html',
      content_file_base64: Buffer.from(html).toString('base64'),
    });
    expect(result.content_text).toMatch(/Downloads\t100\n+Contributors\t20/);
    expect(result.content_text).toMatch(/Heading\n+First\n+Second\n+Quote\n+Code\n+More\n+Last/);
    expect(result.content_text).not.toContain('<table>');
    fetch.mockResolvedValueOnce({ ok: true, contentType: 'text/html', html });
    expect((await new LinkedinSourceService().ingest({ content_source: 'url', content_url: 'https://public.example/table' })).content_text).toBe(
      result.content_text
    );
  });
  it('decodes named/numeric entities once without turning a literal escape into markup', async () => {
    const result = await new LinkedinSourceService().ingest({
      content_source: 'file',
      content_file_name: 'entities.html',
      content_file_base64: Buffer.from('<p>A&#x26;B &copy; &#x1F680; &amp;lt;literal&amp;gt;</p>').toString('base64'),
    });
    expect(result.content_text).toBe('A&B © 🚀 &lt;literal&gt;');
  });
  it('reads a page of deeply nested unclosed elements and unmatched end tags in one pass', async () => {
    const html = `<p>Real text</p>${'<b>'.repeat(170_000)}${'</i>'.repeat(130_000)}`;
    expect(Buffer.byteLength(html)).toBeLessThan(1024 * 1024);

    const file = await new LinkedinSourceService().ingest({
      content_source: 'file',
      content_file_name: 'nested.html',
      content_file_base64: Buffer.from(html).toString('base64'),
    });
    expect(file.content_text).toBe('Real text');
  });
  it('separates table cells a page leaves unclosed, and leaves out form controls and styles', async () => {
    const result = await new LinkedinSourceService().ingest({
      content_source: 'file',
      content_file_name: 'loose.html',
      content_file_base64: Buffer.from(
        '<table><tr><td>a<td>b<tr><th>c<td>d</table><style>p{}</style><select><option>Pick</option></select><textarea>Draft</textarea><p>After</p>'
      ).toString('base64'),
    });
    expect(result.content_text).toMatch(/^a\tb\n+c\td\n+After$/);
  });
  it('ends an option a page leaves unclosed at the next option or the end of its list', async () => {
    const result = await new LinkedinSourceService().ingest({
      content_source: 'file',
      content_file_name: 'options.html',
      content_file_base64: Buffer.from(
        '<p>Before</p><select><option>A<option>B<optgroup label="g"><option>C</select><p>Middle</p><datalist><option>D</datalist><p>After</p>'
      ).toString('base64'),
    });
    expect(result.content_text).toBe('Before\n\nMiddle\n\nAfter');
  });
  it.each([
    ['an unclosed option before a form control', '<p>Before</p><select><option>Pick<input><p>After</p>', 'Before\n\nAfter'],
    ['a script whose code quotes a script tag', '<script/>const example = "<script>";</script><p>Release</p>', 'Release'],
    [
      'an unclosed cell around a nested table',
      '<table><tr><td>outer<table><tr><td>inner</td></tr></table>tail<td>next</td></tr></table>',
      'outer\n\ninner\n\ntail\tnext',
    ],
    ['a self-closing style inside svg', '<svg><style/></svg><p>After</p>', 'After'],
    ['a raw-text end tag followed by a slash', '<script>ignored</script/><p>Release</p>', 'Release'],
    ['cell end tags outside a table', '<p>a</td>b</th>c</p>', 'abc'],
    ['a title that quotes a raw-text end tag', '<title>Guide to </script/> syntax</title><p>Article</p>', 'Guide to </script/> syntax\nArticle'],
  ])('reads %s as a browser would', async (_case, html, expected) => {
    const result = await new LinkedinSourceService().ingest({
      content_source: 'file',
      content_file_name: 'loose.html',
      content_file_base64: Buffer.from(html).toString('base64'),
    });
    expect(result.content_text).toBe(expected);
  });
  it("reads HTML sources in the caller's slot of the shared document read gate, and pasted text outside it", async () => {
    const gate = MktgDocumentReadGate.marketing;
    const withSlot = vi.spyOn(gate, 'withSlot');
    const parse = vi.spyOn(gate, 'parse');
    username.mockReturnValueOnce('writer-a');
    const req = { ip: '203.0.113.9' } as Request;
    const source = new LinkedinSourceService();

    await source.ingest({ content_source: 'file', content_file_name: 'page.html', content_file_base64: Buffer.from('<p>File</p>').toString('base64') }, req);
    fetch.mockResolvedValueOnce({ ok: true, contentType: 'text/html', html: '<p>Page</p>' });
    await source.ingest({ content_source: 'url', content_url: 'https://public.example/page' }, req);
    await source.ingest({ content_source: 'text', content_text: 'Pasted' }, req);
    await source.ingest({ content_source: 'file', content_file_name: 'notes.txt', content_file_base64: Buffer.from('Plain').toString('base64') }, req);

    expect(withSlot.mock.calls.map(([user]) => user)).toEqual(['writer-a', 'ip:203.0.113.9']);
    expect(parse).toHaveBeenCalledTimes(2);
    withSlot.mockRestore();
    parse.mockRestore();
  });
  it('refuses an HTML source while the caller already has too many reads waiting', async () => {
    const withSlot = vi.spyOn(MktgDocumentReadGate.marketing, 'withSlot').mockResolvedValueOnce(null);
    await expect(
      new LinkedinSourceService().ingest({
        content_source: 'file',
        content_file_name: 'page.html',
        content_file_base64: Buffer.from('<p>File</p>').toString('base64'),
      })
    ).rejects.toMatchObject({ validationErrors: [{ message: 'LFX One is still reading your other sources. Try again in a moment.' }] });
    expect(withSlot).toHaveBeenCalledWith('ip:unknown', expect.any(Function));
    withSlot.mockRestore();
  });
  it('refuses binary, unsupported and oversize uploads', async () => {
    for (const answers of [
      { content_file_name: 'binary.txt', content_file_base64: '/w==' },
      { content_file_name: 'file.pdf', content_file_base64: 'YWJj' },
      { content_file_name: 'large.txt', content_file_base64: 'a'.repeat(1400000) },
    ]) {
      await expect(new LinkedinSourceService().ingest({ content_source: 'file', ...answers })).rejects.toThrow();
    }
    await expect(
      new LinkedinSourceService().ingest({ content_source: 'file', content_file_name: 'unsupported.bin', content_file_base64: 'YWJj' })
    ).rejects.toMatchObject({ validationErrors: [{ message: `Upload a UTF-8 ${LINKEDIN_FILE_TYPES_LABEL} file.` }] });
  });
  it('fetches with the existing SSRF-safe helper and uses the actual page text', async () => {
    fetch.mockResolvedValue({ ok: true, contentType: 'text/html', html: '<p>Fetched release</p>', finalUrl: 'https://public.example/release' });
    const result = await new LinkedinSourceService().ingest({
      content_source: 'url',
      content_url: 'https://public.example/release',
      content_text: 'Do not trust client text',
    });
    expect(fetch).toHaveBeenCalledWith(
      'https://public.example/release',
      expect.any(AbortSignal),
      expect.objectContaining({ maxResponseBytes: 1048576, allowedContentTypes: expect.arrayContaining(['text/html', 'text/plain']) })
    );
    expect(result.content_text).toBe('Fetched release');
  });
  it.each(['text/plain', 'text/markdown'])('preserves literal angle brackets and Markdown autolinks from %s URLs', async (contentType) => {
    fetch.mockResolvedValueOnce({ ok: true, contentType, html: '  List<T>\n<https://public.example/release>  ' });
    const result = await new LinkedinSourceService().ingest({ content_source: 'url', content_url: 'https://public.example/release' });
    expect(result.content_text).toBe('List<T>\n<https://public.example/release>');
  });

  it('preserves specific credential, HTTP, empty-page and file validation reasons', async () => {
    const source = new LinkedinSourceService();
    await expect(source.ingest({ content_source: 'url', content_url: 'https://secret@public.example/' })).rejects.toMatchObject({
      validationErrors: [{ message: 'URLs must not contain credentials.' }],
    });
    expect(fetch).not.toHaveBeenCalled();
    fetch.mockResolvedValueOnce({ ok: false, html: '' });
    await expect(source.ingest({ content_source: 'url', content_url: 'https://public.example/' })).rejects.toMatchObject({
      validationErrors: [{ message: 'The page could not be fetched. Paste its text instead.' }],
    });
    fetch.mockResolvedValueOnce({ ok: true, contentType: 'text/html', html: '<script>hidden</script>' });
    await expect(source.ingest({ content_source: 'url', content_url: 'https://public.example/' })).rejects.toMatchObject({
      validationErrors: [{ message: 'Supply readable content, up to 1 MB.' }],
    });
    await expect(source.ingest({ content_source: 'file', content_file_name: 'empty.txt', content_file_base64: '' })).rejects.toMatchObject({
      validationErrors: [{ message: 'Supply readable content, up to 1 MB.' }],
    });
    await expect(
      source.ingest({ content_source: 'file', content_file_name: 'large.txt', content_file_base64: Buffer.alloc(1048577, 'x').toString('base64') })
    ).rejects.toMatchObject({ validationErrors: [{ message: 'The uploaded file exceeds 1 MB.' }] });
  });
  it('logs transport failure classification without logging the source URL or error message', async () => {
    fetch.mockRejectedValueOnce(Object.assign(new Error('https://private-data.example/?token=personal'), { code: 'ECONNRESET' }));
    await expect(new LinkedinSourceService().ingest({ content_source: 'url', content_url: 'https://public.example/' })).rejects.toThrow();
    expect(debug).toHaveBeenCalledWith(undefined, 'linkedin_source_fetch', 'Public source fetch failed', {
      source_failure: { name: 'Error', code: 'ECONNRESET' },
    });
    expect(warning).not.toHaveBeenCalled();
    expect(JSON.stringify(debug.mock.calls)).not.toContain('personal');
  });
  it('surfaces fetch refusals rather than running on an empty or private page', async () => {
    fetch.mockRejectedValue(new Error('private address'));
    await expect(new LinkedinSourceService().ingest({ content_source: 'url', content_url: 'https://127.0.0.1' })).rejects.toThrow(
      'Validation failed for content'
    );
    await expect(new LinkedinSourceService().ingest({ content_source: 'url', content_url: 'https://secret@public.example/' })).rejects.toThrow();
  });
});
