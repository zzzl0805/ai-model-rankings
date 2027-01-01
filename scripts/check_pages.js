#!/usr/bin/env node
/* v1.15.0-D0 release gate: sweep every page declared in app.json.
 *
 * Contract: docs/features/v1.15d0-release-gate.md (Round 2)
 *   - pages come from app.json `pages` + `subpackages`/`subPackages`
 *   - expected page count derived from app.json (pages + subpackages)
 *   - every page has .js/.json/.wxml/.wxss on disk
 *   - automator reLaunch each page; any console.error / exception -> exit 1
 *   - watchdog: launch 60s, single page 20s, total 600s; always close
 *   - prints PAGE_COUNT / PAGE_ERRORS
 *
 * Env:
 *   WECHAT_CLI              devtools cli path (tests/failure injection)
 *   WECHAT_AUTOMATOR_WS     connect to existing automation port (skip launch; e.g. ws://127.0.0.1:9422)
 *   CHECK_PAGES_COUNT_FILE  optional path; writes {pages, errors, ok}
 *
 * Exit: 0 all pages clean / 1 any gate failure.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const MP_ROOT = path.join(ROOT, 'miniprogram');
const APP_JSON = path.join(MP_ROOT, 'app.json');
const CLI = process.env.WECHAT_CLI || '/Applications/wechatwebdevtools.app/Contents/MacOS/cli';
const WS_ENDPOINT = process.env.WECHAT_AUTOMATOR_WS || '';
const COUNT_FILE = process.env.CHECK_PAGES_COUNT_FILE || '';

const PAGE_EXTS = ['.js', '.json', '.wxml', '.wxss'];
const LAUNCH_TIMEOUT_MS = 60 * 1000;
const PAGE_TIMEOUT_MS = 20 * 1000;
const TOTAL_TIMEOUT_MS = 600 * 1000;
const PAGE_SETTLE_MS = 300;
const CLOSE_TIMEOUT_MS = 15 * 1000;

let mp = null;
let closing = false;
let hardExitCode = 0;
let totalTimer = null;
let currentPage = '(startup)';
let pagesMeta = [];
const pageErrors = [];

function stringify(value) {
  if (typeof value === 'string') return value;
  if (value instanceof Error) return value.stack || value.message;
  try {
    return JSON.stringify(value);
  } catch (e) {
    return String(value);
  }
}

function writeCountFile(ok) {
  if (!COUNT_FILE) return;
  try {
    fs.writeFileSync(COUNT_FILE, JSON.stringify({
      pages: pagesMeta.length,
      errors: pageErrors.length,
      ok: ok === true && pageErrors.length === 0
    }) + '\n');
  } catch (e) {
    console.error('WARN count file: ' + e.message);
  }
}

function withTimeout(promise, ms, label) {
  let timer = null;
  const timeout = new Promise(function (_, reject) {
    timer = setTimeout(function () {
      reject(new Error('TIMEOUT ' + label + ' after ' + ms + 'ms'));
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(function () {
    if (timer) clearTimeout(timer);
  });
}

async function shutdown(code) {
  if (code > hardExitCode) hardExitCode = code;
  if (closing) return;
  closing = true;
  if (totalTimer) {
    clearTimeout(totalTimer);
    totalTimer = null;
  }
  if (pagesMeta.length) {
    console.log('PAGE_COUNT ' + pagesMeta.length);
    console.log('PAGE_ERRORS ' + pageErrors.length);
  }
  writeCountFile(code === 0);
  if (mp) {
    const instance = mp;
    mp = null;
    try {
      if (WS_ENDPOINT && typeof instance.disconnect === 'function') {
        instance.disconnect();
      } else {
        await withTimeout(instance.close(), CLOSE_TIMEOUT_MS, 'close');
      }
    } catch (e) {
      console.error('WARN close: ' + e.message);
    }
  }
  // Let stdout (a pipe under release.sh | tee) flush before exiting.
  await new Promise(function (resolve) { setTimeout(resolve, 20); });
  process.exit(hardExitCode);
}

function startTotalWatchdog() {
  totalTimer = setTimeout(function () {
    console.error('FAIL total watchdog timeout after ' + TOTAL_TIMEOUT_MS + 'ms');
    void shutdown(1);
  }, TOTAL_TIMEOUT_MS);
}

function loadPageList() {
  const app = JSON.parse(fs.readFileSync(APP_JSON, 'utf8'));
  const pages = [];
  const duplicates = [];
  const seen = Object.create(null);

  function add(route, file) {
    if (seen[route]) duplicates.push(route);
    seen[route] = true;
    pages.push({ route: route, file: file });
  }

  (app.pages || []).forEach(function (entry) {
    const file = String(entry).replace(/^\/+/, '');
    add('/' + file, file);
  });

  ['subpackages', 'subPackages'].forEach(function (key) {
    if (!Array.isArray(app[key])) return;
    app[key].forEach(function (sub) {
      const root = String(sub.root || '').replace(/^\/+|\/+$/g, '');
      (sub.pages || []).forEach(function (entry) {
        const rel = (root ? root + '/' : '') + String(entry).replace(/^\/+/, '');
        add('/' + rel, rel);
      });
    });
  });

  return { pages: pages, duplicates: duplicates };
}

function checkPageFiles(pages) {
  const missing = [];
  pages.forEach(function (page) {
    PAGE_EXTS.forEach(function (ext) {
      const abs = path.join(MP_ROOT, page.file + ext);
      if (!fs.existsSync(abs)) missing.push(path.relative(ROOT, abs));
    });
  });
  return missing;
}

function checkLogin() {
  if (!fs.existsSync(CLI)) return 'cli not found: ' + CLI;
  const result = spawnSync(CLI, ['islogin'], { encoding: 'utf8', timeout: 45000 });
  if (result.error) return 'cli islogin failed: ' + result.error.message;
  const output = String(result.stdout || '') + String(result.stderr || '');
  if (!/"login"\s*:\s*true/.test(output)) {
    const tail = output.trim().split('\n').slice(-3).join(' | ');
    return 'not logged in (cli islogin): ' + tail;
  }
  return '';
}

function attachErrorListeners(instance) {
  instance.on('console', function (entry) {
    if (!entry || entry.type !== 'error') return;
    const text = (entry.args || []).map(stringify).join(' ');
    pageErrors.push({ page: currentPage, kind: 'console.error', text: text });
    console.error('ERROR [' + currentPage + '] console.error ' + text);
  });
  instance.on('exception', function (entry) {
    const text = stringify(entry);
    pageErrors.push({ page: currentPage, kind: 'exception', text: text });
    console.error('ERROR [' + currentPage + '] exception ' + text);
  });
}

async function main() {
  const appConfig = JSON.parse(fs.readFileSync(APP_JSON, 'utf8'));
  const loaded = loadPageList();
  let expectedPages = (appConfig.pages || []).length;
  (appConfig.subpackages || appConfig.subPackages || []).forEach(function (sub) {
    expectedPages += (sub.pages || []).length;
  });
  pagesMeta = loaded.pages;
  console.log('page manifest: ' + loaded.pages.length + ' pages from app.json');

  if (loaded.duplicates.length) {
    console.error('FAIL duplicate routes: ' + loaded.duplicates.join(', '));
    return shutdown(1);
  }
  if (loaded.pages.length !== expectedPages) {
    console.error('FAIL page count ' + loaded.pages.length + ' != ' + expectedPages);
    return shutdown(1);
  }

  const missing = checkPageFiles(loaded.pages);
  if (missing.length) {
    console.error('FAIL missing page files:\n  ' + missing.join('\n  '));
    return shutdown(1);
  }
  console.log('page files OK (' + loaded.pages.length + ' x ' + PAGE_EXTS.length + ')');

  const loginError = checkLogin();
  if (loginError) {
    console.error('FAIL ' + loginError);
    return shutdown(1);
  }
  console.log('cli islogin OK');

  let automator;
  try {
    automator = require('miniprogram-automator');
  } catch (e) {
    console.error('FAIL miniprogram-automator not installed: ' + e.message);
    return shutdown(1);
  }

  startTotalWatchdog();
  const instance = await withTimeout(WS_ENDPOINT
    ? automator.connect({ wsEndpoint: WS_ENDPOINT })
    : automator.launch({
      cliPath: CLI,
      projectPath: ROOT,
      trustProject: true,
      timeout: LAUNCH_TIMEOUT_MS
    }), LAUNCH_TIMEOUT_MS, WS_ENDPOINT ? 'connect' : 'launch');
  mp = instance;
  attachErrorListeners(instance);
  console.log('automator launched');
  try { await withTimeout(instance.reLaunch('/pages/index/index'), PAGE_TIMEOUT_MS, 'reset index'); await new Promise(function (r) { setTimeout(r, 1200); }); } catch (e) {}

  for (let i = 0; i < loaded.pages.length; i++) {
    const page = loaded.pages[i];
    if (Date.now() - startedAt > TOTAL_TIMEOUT_MS) {
      console.error('FAIL total watchdog budget exhausted before ' + page.route);
      return shutdown(1);
    }
    currentPage = page.route;
    const tabPages = new Set((((appConfig || {}).tabBar || {}).list || []).map(function (x) { return String(x.pagePath || '').replace(/^\/+/, ''); }));
    const routeKey = String(page.route || '').replace(/^\/+/, '');
    const navName = tabPages.has(routeKey) ? 'switchTab' : 'reLaunch';
    const nav = instance[navName].bind(instance);
    let handle = null;
    let actual = '';
    for (let attempt = 0; attempt < 4; attempt++) {
      handle = await withTimeout(nav(page.route), PAGE_TIMEOUT_MS, navName + ' ' + page.route);
      actual = String((handle && handle.path) || '').replace(/^\/+/, '');
      if (handle && actual === page.file) break;
      await new Promise(function (r) { setTimeout(r, 700); });
    }
    if (!handle) throw new Error(navName + ' returned no page: ' + page.route);
    if (actual !== page.file) {
      throw new Error(navName + ' mismatch: ' + page.route + ' -> ' + actual);
    }
    if (typeof handle.waitFor === 'function') {
      await handle.waitFor(PAGE_SETTLE_MS);
    }
    console.log('OK ' + (i + 1) + '/' + loaded.pages.length + ' ' + page.route);
  }

  if (pageErrors.length) {
    console.error('FAIL ' + pageErrors.length + ' console error(s) across ' + loaded.pages.length + ' pages');
    return shutdown(1);
  }
  console.log('OK pages ' + loaded.pages.length + ' 0 error');
  return shutdown(0);
}

const startedAt = Date.now();
main().catch(function (error) {
  console.error('FAIL ' + (error && (error.stack || error.message) || String(error)));
  void shutdown(1);
});
