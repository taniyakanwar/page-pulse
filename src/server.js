import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AuditError, auditUrl } from './audit.js';

const PORT = Number(process.env.PORT ?? 3000);
const ROOT = join(fileURLToPath(new URL('..', import.meta.url)), 'public');

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml'
};

const server = createServer(async (request, response) => {
  const requestUrl = new URL(request.url ?? '/', `http://${request.headers.host}`);

  try {
    if (request.method === 'POST' && requestUrl.pathname === '/api/audit') {
      await handleAudit(request, response);
      return;
    }

    if (request.method === 'GET') {
      await serveStatic(requestUrl.pathname, response);
      return;
    }

    sendJson(response, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' } });
  } catch (error) {
    console.error('Audit error:', error.message, error.code ?? '');
    const status = error instanceof AuditError ? error.status : 500;
    const code = error instanceof AuditError ? error.code : 'INTERNAL_ERROR';
    const message = error instanceof AuditError ? error.message : 'Something went wrong while auditing the page.';
    const responseStatus = error instanceof AuditError ? 200 : status;
    sendJson(response, responseStatus, { error: { code, message, status } });
  }
});

server.listen(PORT, () => {
  console.log(`Page Pulse is running at http://localhost:${PORT}`);
});

async function handleAudit(request, response) {
  const body = await readJsonBody(request);
  const report = await auditUrl(body.url);
  sendJson(response, 200, { report });
}

async function readJsonBody(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 4096) {
      throw new AuditError(413, 'REQUEST_TOO_LARGE', 'The request body is too large.');
    }
  }

  try {
    return body ? JSON.parse(body) : {};
  } catch {
    throw new AuditError(400, 'INVALID_JSON', 'The request body must be valid JSON.');
  }
}

async function serveStatic(pathname, response) {
  const safePath = pathname === '/' ? '/index.html' : pathname;
  const filePath = normalize(join(ROOT, safePath));

  if (!filePath.startsWith(ROOT)) {
    sendJson(response, 403, { error: { code: 'FORBIDDEN', message: 'Forbidden.' } });
    return;
  }

  try {
    const file = await readFile(filePath);
    response.writeHead(200, {
      'content-type': contentTypes[extname(filePath)] ?? 'application/octet-stream',
      'cache-control': 'no-store'
    });
    response.end(file);
  } catch {
    const file = await readFile(join(ROOT, 'index.html'));
    response.writeHead(404, { 'content-type': contentTypes['.html'] });
    response.end(file);
  }
}

function sendJson(response, status, payload) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(payload));
}
