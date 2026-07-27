import test from 'node:test';
import assert from 'node:assert/strict';

import { buildReport, normalizeUrl, AuditError } from '../audit.js';

function createReport(html, overrides = {}) {
  return buildReport({
    finalUrl: 'https://example.com/',
    httpStatus: 200,
    responseTimeMs: 150,
    contentType: 'text/html; charset=utf-8',
    html,
    serverIp: '93.184.216.34',
    siteFiles: {
      robotsTxt: true,
      sitemap: true,
      robotsTxtUrl: 'https://example.com/robots.txt',
      sitemapUrl: 'https://example.com/sitemap.xml'
    },
    ...overrides
  });
}

test('buildReport parses a valid HTML page (happy path)', () => {
  const html = `
<!DOCTYPE html>
<html lang="en">
<head>
<title>Example Site</title>
<meta name="description" content="This is a sample website for testing.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="canonical" href="https://example.com/">
</head>
<body>

<h1>Welcome</h1>

<p>Hello world from Page Pulse testing.</p>

<img src="cat.jpg">
<img src="dog.jpg" alt="Dog">

</body>
</html>
`;

  const report = createReport(html);

  assert.equal(report.title, 'Example Site');
  assert.equal(report.metaDescription, 'This is a sample website for testing.');
  assert.equal(report.h1Count, 1);
  assert.equal(report.imagesMissingAlt, 1);
  assert.ok(report.wordCount > 0);

  assert.equal(report.httpStatus, 200);
  assert.equal(report.ok, true);
});

test('buildReport handles missing title', () => {
  const html = `
<html>
<head></head>
<body>
<h1>Hello</h1>
<p>Testing page.</p>
</body>
</html>
`;

  const report = createReport(html);

  assert.equal(report.title, '');
  assert.equal(report.h1Count, 1);
});

test('buildReport handles missing meta description', () => {
  const html = `
<html>
<head>
<title>My Test Page</title>
</head>
<body>

<h1>Heading</h1>

<p>Some content here.</p>

</body>
</html>
`;

  const report = createReport(html);

  assert.equal(report.title, 'My Test Page');
  assert.equal(report.metaDescription, '');
});

test('buildReport counts multiple H1 tags correctly', () => {
  const html = `
<html>
<body>

<h1>First</h1>

<h1>Second</h1>

<h1>Third</h1>

</body>
</html>
`;

  const report = createReport(html);

  assert.equal(report.h1Count, 3);
});

test('buildReport counts images missing alt text', () => {
  const html = `
<html>
<body>

<img src="one.jpg">

<img src="two.jpg">

<img src="three.jpg" alt="Three">

</body>
</html>
`;

  const report = createReport(html);

  assert.equal(report.images.total, 3);
  assert.equal(report.images.withAlt, 1);
  assert.equal(report.imagesMissingAlt, 2);
});

test('buildReport handles empty HTML without crashing', () => {
  const report = createReport('');

  assert.equal(report.title, '');
  assert.equal(report.metaDescription, '');
  assert.equal(report.h1Count, 0);
  assert.equal(report.imagesMissingAlt, 0);
  assert.equal(report.wordCount, 0);
});

test('normalizeUrl automatically prepends https', () => {
  const url = normalizeUrl('example.com');

  assert.equal(url.href, 'https://example.com/');
});

test('normalizeUrl rejects empty input', () => {
  assert.throws(
    () => normalizeUrl(''),
    (err) => {
      assert.ok(err instanceof AuditError);
      assert.equal(err.code, 'INVALID_URL');
      return true;
    }
  );
});

test('normalizeUrl rejects unsupported protocol', () => {
  assert.throws(
    () => normalizeUrl('ftp://example.com'),
    (err) => {
      assert.ok(err instanceof AuditError);
      assert.equal(err.code, 'UNSUPPORTED_PROTOCOL');
      return true;
    }
  );
});