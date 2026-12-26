#!/usr/bin/env node
'use strict';
/* Quiet Premium release guard: main package estimate (same st_size logic as release.sh) + 20KB headroom. */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const LIMIT = 2 * 1024 * 1024;
const MIN_HEADROOM = 20 * 1024;
const project = JSON.parse(fs.readFileSync(path.join(ROOT, 'project.config.json'), 'utf8'));
const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'miniprogram/app.json'), 'utf8'));
const mpRoot = path.resolve(ROOT, project.miniprogramRoot || '');
const excludes = [];
if (project.cloudfunctionRoot) excludes.push(path.resolve(ROOT, project.cloudfunctionRoot));
const subs = [];
if (Array.isArray(app.subpackages)) subs.push.apply(subs, app.subpackages);
if (Array.isArray(app.subPackages)) subs.push.apply(subs, app.subPackages);
subs.forEach(function (sub) {
  if (sub.root) excludes.push(path.resolve(mpRoot, sub.root));
});
const ignoreRules = (project.packOptions && project.packOptions.ignore) || [];
function rel(abs, base) {
  return path.relative(base, abs).split(path.sep).join('/');
}
function excluded(abs) {
  return excludes.some(function (dir) { return abs === dir || abs.indexOf(dir + path.sep) === 0; });
}
function ignored(abs, isDir) {
  const targets = [rel(abs, mpRoot), rel(abs, ROOT)];
  return ignoreRules.some(function (item) {
    if (!item) return false;
    const type = typeof item === 'string' ? 'file' : item.type;
    const value = typeof item === 'string' ? item : item.value;
    if (!value) return false;
    const clean = String(value).replace(/^\.?\//, '').replace(/\/$/, '');
    switch (type) {
      case 'file': return targets.indexOf(clean) >= 0;
      case 'folder': return isDir && targets.some(function (t) { return t === clean || t.indexOf(clean + '/') === 0; });
      case 'suffix': return targets.some(function (t) { return t.slice(-clean.length) === clean; });
      case 'prefix': return targets.some(function (t) { return t.indexOf(clean) === 0; });
      case 'regexp':
        try { const re = new RegExp(clean); return targets.some(function (t) { return re.test(t); }); }
        catch (e) { return false; }
      default: return false;
    }
  });
}
let bytes = 0;
let files = 0;
function walk(dir) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (entry) {
    const abs = path.join(dir, entry.name);
    if (excluded(abs) || ignored(abs, entry.isDirectory())) return;
    if (entry.isDirectory()) { walk(abs); return; }
    if (!entry.isFile()) return;
    bytes += fs.statSync(abs).size;
    files++;
  });
}
walk(mpRoot);
const headroom = LIMIT - bytes;
if (bytes >= LIMIT || headroom < MIN_HEADROOM) {
  console.error('PACKAGE_SIZE_FAILED bytes=' + bytes + ' limit=' + LIMIT + ' headroom=' + headroom + ' minHeadroom=' + MIN_HEADROOM);
  process.exit(1);
}
console.log('PACKAGE_SIZE_OK files=' + files + ' bytes=' + bytes + ' limit=' + LIMIT + ' headroom=' + headroom);
