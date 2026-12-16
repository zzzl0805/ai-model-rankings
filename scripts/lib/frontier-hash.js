'use strict';
/**
 * v2.0.1e canonical frontier hash.
 * sha256-canonical-json-v1:
 * - object keys sorted lexicographically recursively
 * - arrays keep order
 * - JSON.stringify with no whitespace
 * - UTF-8
 * - top-level contentHash / hashAlgorithm / frontierRevision excluded
 */
const crypto = require('crypto');

function canonical(v) {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === 'object') {
    const out = {};
    Object.keys(v).sort().forEach(function (k) {
      out[k] = canonical(v[k]);
    });
    return out;
  }
  return v;
}

function canonicalString(doc) {
  const clone = JSON.parse(JSON.stringify(doc || {}));
  delete clone.contentHash;
  delete clone.hashAlgorithm;
  delete clone.frontierRevision;
  return JSON.stringify(canonical(clone));
}

function computeHash(doc) {
  return crypto.createHash('sha256').update(canonicalString(doc), 'utf8').digest('hex');
}

function verifyHash(doc) {
  if (!doc || typeof doc.contentHash !== 'string' || !/^[0-9a-f]{64}$/.test(doc.contentHash)) return false;
  return computeHash(doc) === doc.contentHash;
}

module.exports = { canonical: canonical, canonicalString: canonicalString, computeHash: computeHash, verifyHash: verifyHash };
