#!/usr/bin/env node
// Issue #63: this tool is a node program. Running it as "bash scripts/<tool>.mjs" would
// execute the JavaScript as shell commands: most lines only print "command not found",
// but a line naming import resolves to /usr/bin/import (ImageMagick) and hangs the
// pipeline. The "if (...) {" trip line below is a bash syntax error, so a wrong
// interpreter aborts at parse time before any body line runs. The comparison against a
// sentinel is deliberate: GitHub Actions EXPORTS BASH_VERSION, so the bare truthiness
// check issue #63 sketched would refuse every legitimate node run on the CI runner
// (measured: env BASH_VERSION=5.2.15 node scripts/ledger-audit.mjs exits 2 with the
// naive check). The sentinel makes the line dead code under node and a parse-time
// refusal under bash. No backticks in this comment on purpose: bash executes whatever
// they name before reaching the trip line.
if (process.env.BASH_VERSION === '__bash-is-interpreting-me__') {
  console.error("this tool is a node program; run it with: node " + process.argv[1]);
  process.exit(2);
}
// Dependency-free static server: repo root is the web root, / -> public/index.html.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(import.meta.dirname, '..');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

export function startServer(port = 0) {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      let path = decodeURIComponent(url.pathname);
      if (path === '/' || path === '') path = '/public/index.html';
      const file = normalize(join(ROOT, path));
      if (file !== ROOT && !file.startsWith(ROOT + '/')) {
        res.writeHead(403, { 'content-type': 'text/plain' });
        res.end('forbidden');
        return;
      }
      const body = await readFile(file);
      res.writeHead(200, {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        'cache-control': 'no-store',
      });
      res.end(body);
    } catch (err) {
      res.writeHead(err.code === 'ENOENT' ? 404 : 500, { 'content-type': 'text/plain' });
      res.end(String(err.code ?? err.message));
    }
  });
  return new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () => done(server));
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] ?? 8089);
  const server = await startServer(port);
  console.log(`serving ${ROOT} at http://127.0.0.1:${server.address().port}/`);
}
