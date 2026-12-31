#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const { computeHash } = require('./lib/frontier-hash.js');

const ROOT = path.resolve(__dirname, '..');
function arg(n, d) { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : d; }
const APPROVED = path.resolve(ROOT, arg('--approved', path.join(ROOT, 'pipeline', 'frontier.approved.json')));
const SEED = path.resolve(ROOT, arg('--out', path.join(ROOT, 'miniprogram', 'data', 'frontier.js')));

function slimEvent(e) {
  const out = {};
  [
    'id', 'entityType', 'entityId', 'type', 'cardKind', 'contentKind', 'audience', 'tasks', 'surfaces',
    'contentStatus', 'verificationLevel', 'claimType', 'title', 'summaryZh', 'whyZh',
    'lensCopy', 'tags', 'cnAvailability', 'price', 'license', 'evidenceSource',
    'whySignature', 'what', 'howToTry', 'limits', 'env', 'licenseNote', 'marketSignal', 'secondaryEvidence',
    'subtitle', 'shortNew', 'shortUnique',
    'whyFrontier', 'whatsNew', 'unique', 'investorLogic',
    'publishedAt', 'observedAt', 'snapshotAt', 'fetchedAt', 'verifiedAt', 'firstReportedAt',
    'snapshotName', 'relatedProductIds', 'relatedModelIds', 'repoUrl', 'stars', 'forks',
    'language', 'pushedAt', 'affectedVersions', 'fixedVersions', 'cveIds', 'breakingChanges',
    'deprecatedModules', 'deprecatedBackends', 'removalVersion', 'goodBuild', 'badBuild',
    'culpritCommit', 'culpritRef', 'perfDelta', 'repro', 'rollback',
    'affectedSpec', 'fixedSpec'
  ].forEach(function (k) { if (e[k] !== undefined) out[k] = e[k]; });
  return out;
}

function slimProduct(p) {
  const out = {};
  [
    'id', 'entityType', 'entityId', 'name', 'displayName', 'snapshotName', 'vendor', 'type',
    'category', 'productDetail', 'verificationLevel', 'license', 'price', 'cnAvailability',
    'repoUrl', 'officialUrl', 'stars', 'forks', 'language', 'pushedAt', 'introZh',
    'capabilities', 'engineerNotes', 'legacy', 'evidenceSource', 'snapshotAt', 'fetchedAt',
    'verifiedAt', 'snapshotPath'
  ].forEach(function (k) { if (p[k] !== undefined) out[k] = p[k]; });
  return out;
}

function main() {
  const doc = JSON.parse(fs.readFileSync(APPROVED, 'utf8'));
  doc.schemaVersion = doc.schemaVersion || '2.0.1e';
  doc.contentVersion = doc.contentVersion || '2026-12-14.5';
  doc.contentHash = computeHash(doc);
  doc.hashAlgorithm = 'sha256-canonical-json-v1';
  doc.frontierRevision = doc.schemaVersion + ':' + doc.contentVersion + ':' + doc.contentHash.slice(0, 12);
  fs.writeFileSync(APPROVED, JSON.stringify(doc, null, 2) + '\n');

  const slim = {
    schemaVersion: doc.schemaVersion,
    contentVersion: doc.contentVersion,
    contentHash: doc.contentHash,
    hashAlgorithm: doc.hashAlgorithm,
    enabled: doc.enabled !== false,
    updated: doc.updated,
    revision: doc.revision,
    frontierRevision: doc.frontierRevision,
    contentReviewedAt: doc.contentReviewedAt,
    contentReviewedBy: doc.contentReviewedBy,
    research: doc.research,
    presets: doc.presets,
    lenses: doc.lenses,
    legacyAliases: doc.legacyAliases || {},
    tombstones: doc.tombstones || {},
    events: (doc.events || []).map(slimEvent),
    products: (doc.products || []).map(slimProduct)
  };
  const body = 'module.exports = ' + JSON.stringify(slim) + ';\n';
  fs.writeFileSync(SEED, body);
  console.log('frontier hash', doc.contentHash, 'revision', doc.frontierRevision);
  console.log('approved', fs.statSync(APPROVED).size, 'seed', fs.statSync(SEED).size);
  if (fs.statSync(SEED).size > 48 * 1024) {
    console.error('FAIL seed > 48KB');
    process.exit(1);
  }
}
main();
