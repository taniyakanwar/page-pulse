import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReport, normalizeUrl } from '../src/audit.js';

test('normalizes URLs without a protocol to HTTPS', () => {
  const url = normalizeUrl('example.com/path');
  assert.equal(url.href, 'https://example.com/path');
});

test('rejects unsupported protocols', () => {
  assert.throws(() => normalizeUrl('ftp://example.com'), /Only HTTP and HTTPS/);
});

test('builds the expected report from HTML', () => {
  const report = buildReport({
    finalUrl: 'https://example.com/',
    httpStatus: 200,
    responseTimeMs: 128,
    contentType: 'text/html',
    html: `
      <html>
        <head>
          <title>Example &amp; Test</title>
          <meta name="description" content="A useful description">
        </head>
        <body>
          <h1>Hello</h1>
          <img src="/one.jpg">
          <img src="/two.jpg" alt="">
          <img src="/three.jpg" alt="Useful text">
          <script>ignored words here</script>
          <p>This page has visible words.</p>
        </body>
      </html>
    `
  });

  assert.equal(report.title, 'Example & Test');
  assert.equal(report.metaDescription, 'A useful description');
  assert.equal(report.h1Count, 1);
  assert.equal(report.imagesMissingAlt, 2);
  assert.equal(report.wordCount, 6);
  assert.equal(typeof report.score, 'number');
  assert.equal(report.seo.titleLength, 14);
  assert.equal(report.images.total, 3);
  assert.equal(report.links.total, 0);
  assert.ok(Array.isArray(report.recommendations));
});
