#!/usr/bin/env bash
# v1.15.0-D0 release gate — the only allowed mini-program upload entry.
#
# Usage:
#   scripts/release.sh <version> [description]
#
# Examples:
#   scripts/release.sh 1.15.0 "D0 release gate + data trust"
#
# Env:
#   WECHAT_CLI                  devtools CLI path override (for tests only)
#   RELEASE_FAIL_STEP=<step>    test-only: force the matching gate to fail (no upload)
#   RELEASE_FIXTURE=<dir>       fixture dir; default latest pipeline/fixtures/v*
#   MAIN_PACKAGE_ACTUAL_BYTES   optional devtools-reported main package size
#
# Gates (all must pass; upload is the last step):
#   islogin, fixture_meta, admin_route,
#   check_identity, check_profiles, check_profile_data, check_list_price,
#   check_fixture, check_audit, check_cost_value, check_radar, check_radar_sync, check_frontier, check_quiet_ui, check_superdesign_ui, check_frontier_ui, check_subscription_quota, check_frontier_revision, check_visual_tokens, check_skill_evidence, check_product_gates, check_pages, page_count,
#   health_check, package_size, manifest, upload
#
# Manifest: pipeline/output/release-<version>.json (git-ignored).
# Do not call `cli upload` or the IDE upload button directly.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CLI="${WECHAT_CLI:-/Applications/wechatwebdevtools.app/Contents/MacOS/cli}"

if [ "${1:-}" = "" ]; then
  echo "usage: scripts/release.sh <version> [description]" >&2
  exit 2
fi
VERSION="$1"
DESC="${2:-v$VERSION release gate}"
if ! [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+[0-9A-Za-z._-]*$ ]]; then
  echo "invalid version: $VERSION (expected x.y.z)" >&2
  exit 2
fi

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/release-gate.XXXXXX")"
RUN_LOG="$TMP_DIR/run.log"
GATES_FILE="$TMP_DIR/gates.tsv"
UPLOAD_LOG="$TMP_DIR/upload.log"
UPLOAD_INFO="$TMP_DIR/upload-info.json"
UPLOAD_CALLED_FILE="$TMP_DIR/upload.called"
UPLOAD_EXIT_FILE="$TMP_DIR/upload.exit"
UPLOAD_OK_FILE="$TMP_DIR/upload.ok"
PAGE_COUNT_FILE="$TMP_DIR/pages.json"
PACKAGE_JSON="$TMP_DIR/package-size.json"
FIXTURE_JSON="$TMP_DIR/fixture.json"
MANIFEST="$ROOT/pipeline/output/release-$VERSION.json"

mkdir -p "$ROOT/pipeline/output"
: > "$GATES_FILE"

STARTED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
CURRENT_STEP=""
FAILED_STEP=""
DATA_TAG=""
DATA_VERSION=""
PAGE_COUNT=""
PACKAGE_BYTES=""
PACKAGE_LIMIT="$((2 * 1024 * 1024))"

if git -C "$ROOT" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  COMMIT="$(git -C "$ROOT" rev-parse HEAD 2>/dev/null || true)"
  if [ -n "$(git -C "$ROOT" status --porcelain --untracked-files=all 2>/dev/null || true)" ]; then
    GIT_DIRTY="true"
  else
    GIT_DIRTY="false"
  fi
else
  COMMIT="unknown"
  GIT_DIRTY="unknown"
fi

record_gate() {
  local name="$1" result="$2" duration="${3:-0}" detail="${4:-}"
  detail="${detail//$'\t'/ }"
  detail="${detail//$'\n'/ }"
  printf '%s\t%s\t%s\t%s\n' "$name" "$result" "$duration" "$detail" >> "$GATES_FILE"
}

run_step() {
  local name="$1"; shift
  CURRENT_STEP="$name"
  printf '==> %s\n' "$name"
  if [ "${RELEASE_FAIL_STEP:-}" = "$name" ]; then
    echo "FAIL [$name] injected failure (RELEASE_FAIL_STEP=$name)" >&2
    record_gate "$name" fail 0 "injected failure"
    FAILED_STEP="$name"
    return 1
  fi
  local start rc=0 duration
  start="$(date +%s)"
  set +e
  "$@" 2>&1 | tee -a "$RUN_LOG"
  rc=${PIPESTATUS[0]}
  set -e
  duration="$(( $(date +%s) - start ))"
  if [ "$rc" -eq 0 ]; then
    record_gate "$name" pass "$duration" ""
  else
    record_gate "$name" fail "$duration" "exit $rc"
    FAILED_STEP="$name"
  fi
  return "$rc"
}

resolve_fixture() {
  local dir="${RELEASE_FIXTURE:-}"
  if [ -z "$dir" ]; then
    dir="$(find "$ROOT/pipeline/fixtures" -mindepth 1 -maxdepth 1 -type d -name 'v*' | sort | tail -n 1)"
  fi
  case "$dir" in
    /*) ;;
    *) dir="$ROOT/$dir" ;;
  esac
  if [ -z "$dir" ] || [ ! -f "$dir/fixture-meta.json" ]; then
    echo "fixture-meta.json not found: ${dir:-pipeline/fixtures}" >&2
    return 1
  fi
  node - "$dir" "$FIXTURE_JSON" <<'NODE'
const fs = require('fs');
const path = require('path');
const dir = process.argv[2];
const out = process.argv[3];
const metaPath = path.join(dir, 'fixture-meta.json');
const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
const tag = path.basename(dir);
if (!/^[0-9a-f]{64}$/.test(String(meta.dataVersion || meta.sha256 || ''))) {
  console.error('invalid dataVersion in ' + metaPath);
  process.exit(1);
}
if (meta.sourceTag && meta.sourceTag !== tag) {
  console.error('fixture sourceTag ' + meta.sourceTag + ' != dir ' + tag);
  process.exit(1);
}
fs.writeFileSync(out, JSON.stringify({
  tag: tag,
  dataVersion: meta.dataVersion || meta.sha256,
  rawSha256: meta.rawSha256 || null,
  source: 'fixture-meta.json',
  dir: path.relative(process.cwd(), dir).split(path.sep).join('/')
}) + '\n');
console.log('fixture ' + tag + ' dataVersion ' + meta.dataVersion + ' (fixture-meta.json)');
NODE
}

islogin_gate() {
  [ -x "$CLI" ] || { echo "cli not found or not executable: $CLI" >&2; return 1; }
  local out
  out="$("$CLI" islogin 2>&1)" || { echo "$out" >&2; return 1; }
  echo "$out"
  echo "$out" | grep -q '"login"[[:space:]]*:[[:space:]]*true'
}

admin_route_gate() {
  node - "$ROOT/miniprogram/app.json" <<'NODE'
const fs = require('fs');
const app = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const subs = [];
if (Array.isArray(app.subpackages)) subs.push.apply(subs, app.subpackages);
if (Array.isArray(app.subPackages)) subs.push.apply(subs, app.subPackages);
const routes = (app.pages || []).slice();
subs.forEach(function (sub) {
  const root = String(sub.root || '').replace(/^\/+|\/+$/g, '');
  (sub.pages || []).forEach(function (page) {
    routes.push((root ? root + '/' : '') + String(page).replace(/^\/+/, ''));
  });
});
const bad = routes.filter(function (route) {
  return route === 'pages/admin/admin' || /(^|\/)admin\/admin$/.test(route);
});
if (bad.length) {
  console.error('forbidden admin route registered: ' + bad.join(', '));
  process.exit(1);
}
console.log('admin route absent (' + routes.length + ' routes)');
NODE
}

check_pages_gate() {
  CHECK_PAGES_COUNT_FILE="$PAGE_COUNT_FILE" node "$ROOT/scripts/check_pages.js"
}

package_size_gate() {
  node - "$ROOT" "$PACKAGE_JSON" <<'NODE'
const fs = require('fs');
const path = require('path');
const ROOT = process.argv[2];
const OUT = process.argv[3];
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
const limit = 2 * 1024 * 1024;

function rel(abs, base) {
  return path.relative(base, abs).split(path.sep).join('/');
}
function excluded(abs) {
  return excludes.some(function (dir) {
    return abs === dir || abs.indexOf(dir + path.sep) === 0;
  });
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
      case 'file':
        return targets.indexOf(clean) >= 0;
      case 'folder':
        return isDir && targets.some(function (t) {
          return t === clean || t.indexOf(clean + '/') === 0;
        });
      case 'suffix':
        return targets.some(function (t) { return t.slice(-clean.length) === clean; });
      case 'prefix':
        return targets.some(function (t) { return t.indexOf(clean) === 0; });
      case 'regexp':
        try {
          const re = new RegExp(clean);
          return targets.some(function (t) { return re.test(t); });
        } catch (e) {
          return false;
        }
      default:
        return false;
    }
  });
}

let bytes = 0;
let files = 0;
function walk(dir) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (entry) {
    const abs = path.join(dir, entry.name);
    if (excluded(abs) || ignored(abs, entry.isDirectory())) return;
    if (entry.isDirectory()) {
      walk(abs);
      return;
    }
    if (!entry.isFile()) return;
    bytes += fs.statSync(abs).size;
    files++;
  });
}
walk(mpRoot);
const result = {
  bytes: bytes,
  files: files,
  limit: limit,
  miniprogramRoot: rel(mpRoot, ROOT),
  excluded: excludes.map(function (dir) { return rel(dir, ROOT); }).sort(),
  ignoreRules: ignoreRules.length,
  method: 'fs.stat st_size per file (no du)'
};
fs.writeFileSync(OUT, JSON.stringify(result, null, 2) + '\n');
console.log('main package estimate: ' + files + ' files, ' + bytes + ' bytes (' + (bytes / 1024 / 1024).toFixed(3) + ' MB), limit ' + limit);
console.log(bytes >= limit ? 'PACKAGE_OVER_LIMIT' : 'PACKAGE_OK');
NODE
}

manifest_gate() {
  write_manifest "upload_pending"
}

do_upload() {
  : > "$UPLOAD_CALLED_FILE"
  local rc=0 upload_ok=0
  set +e
  "$CLI" upload \
    --version "$VERSION" \
    --desc "$DESC" \
    --project "$ROOT" \
    --info-output "$UPLOAD_INFO" 2>&1 | tee "$UPLOAD_LOG"
  rc=${PIPESTATUS[0]}
  set -e
  # WeChat CLI can exit 0 even when upload fails (e.g. runtimeid error).
  # Require a clean log plus a size report before treating the upload as real.
  if [ "$rc" -eq 0 ] \
    && ! grep -qE '✖ Upload|\[error\]' "$UPLOAD_LOG" \
    && node - "$UPLOAD_INFO" <<'NODE'
const fs = require('fs');
try {
  const d = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const total = d && d.size && Number(d.size.total);
  process.exit(total > 0 ? 0 : 1);
} catch (e) {
  process.exit(1);
}
NODE
  then
    upload_ok=1
  else
    rc=1
  fi
  printf '%s\n' "$rc" > "$UPLOAD_EXIT_FILE"
  if [ "$upload_ok" -eq 1 ]; then
    printf '1\n' > "$UPLOAD_OK_FILE"
  fi
  return "$rc"
}

write_manifest() {
  local status="$1"
  local upload_called=0 upload_ok=0 upload_exit=""
  if [ -f "$UPLOAD_CALLED_FILE" ]; then upload_called=1; fi
  if [ -f "$UPLOAD_OK_FILE" ]; then upload_ok=1; fi
  if [ -f "$UPLOAD_EXIT_FILE" ]; then upload_exit="$(<"$UPLOAD_EXIT_FILE")"; fi

  RELEASE_VERSION="$VERSION" \
  RELEASE_STATUS="$status" \
  RELEASE_FAILED_STEP="${FAILED_STEP:-}" \
  RELEASE_COMMIT="$COMMIT" \
  RELEASE_GIT_DIRTY="$GIT_DIRTY" \
  RELEASE_DATA_TAG="${DATA_TAG:-}" \
  RELEASE_DATA_VERSION="${DATA_VERSION:-}" \
  RELEASE_PAGE_COUNT="${PAGE_COUNT:-}" \
  RELEASE_PACKAGE_BYTES="${PACKAGE_BYTES:-}" \
  RELEASE_PACKAGE_LIMIT="$PACKAGE_LIMIT" \
  RELEASE_PACKAGE_ACTUAL="${MAIN_PACKAGE_ACTUAL_BYTES:-}" \
  RELEASE_UPLOAD_CALLED="$upload_called" \
  RELEASE_UPLOAD_OK="$upload_ok" \
  RELEASE_UPLOAD_EXIT="$upload_exit" \
  RELEASE_STARTED_AT="$STARTED_AT" \
  RELEASE_FINISHED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  node - "$MANIFEST" "$GATES_FILE" "$UPLOAD_LOG" "$UPLOAD_INFO" <<'NODE'
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const manifestPath = process.argv[2];
const gatesPath = process.argv[3];
const uploadLogPath = process.argv[4];
const uploadInfoPath = process.argv[5];
const env = process.env;

function num(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

let gates = [];
try {
  gates = fs.readFileSync(gatesPath, 'utf8').split('\n').filter(Boolean).map(function (line) {
    const parts = line.split('\t');
    return {
      name: parts[0],
      ok: parts[1] === 'pass',
      durationSeconds: Number(parts[2]) || 0,
      detail: parts[3] || ''
    };
  });
} catch (e) {
  gates = [];
}

const hashGates = gates
  .filter(function (gate) { return gate.name !== 'upload' && gate.name !== 'manifest'; })
  .map(function (gate) { return { name: gate.name, ok: gate.ok, detail: gate.detail }; });
const gateHash = crypto.createHash('sha256').update(JSON.stringify({
  version: env.RELEASE_VERSION,
  commit: env.RELEASE_COMMIT,
  dataVersion: env.RELEASE_DATA_VERSION,
  pageCount: num(env.RELEASE_PAGE_COUNT),
  packageBytes: num(env.RELEASE_PACKAGE_BYTES),
  gates: hashGates
})).digest('hex');

let uploadInfo = null;
try {
  if (fs.existsSync(uploadInfoPath)) {
    const raw = fs.readFileSync(uploadInfoPath, 'utf8');
    if (raw.trim()) {
      if (raw.length <= 65536) {
        try {
          uploadInfo = JSON.parse(raw);
        } catch (e) {
          uploadInfo = { text: raw.slice(0, 8192) };
        }
      } else {
        uploadInfo = { text: raw.slice(0, 8192) };
      }
    }
  }
} catch (e) {
  uploadInfo = { error: e.message };
}

let uploadTail = [];
try {
  uploadTail = fs.readFileSync(uploadLogPath, 'utf8').trim().split('\n').slice(-20);
} catch (e) {
  uploadTail = [];
}

const manifest = {
  schemaVersion: 1,
  version: env.RELEASE_VERSION,
  status: env.RELEASE_STATUS,
  failedStep: env.RELEASE_FAILED_STEP || null,
  startedAt: env.RELEASE_STARTED_AT,
  finishedAt: env.RELEASE_FINISHED_AT,
  git: {
    commit: env.RELEASE_COMMIT || 'unknown',
    dirty: env.RELEASE_GIT_DIRTY === 'true' ? true : (env.RELEASE_GIT_DIRTY === 'false' ? false : null)
  },
  data: {
    tag: env.RELEASE_DATA_TAG || null,
    dataVersion: env.RELEASE_DATA_VERSION || null,
    source: 'fixture-meta.json'
  },
  pages: {
    count: num(env.RELEASE_PAGE_COUNT)
  },
  mainPackage: {
    bytes: num(env.RELEASE_PACKAGE_BYTES),
    limit: num(env.RELEASE_PACKAGE_LIMIT),
    devtoolsActualBytes: num(env.RELEASE_PACKAGE_ACTUAL),
    method: 'fs.stat st_size per file (no du)'
  },
  gates: gates,
  gateHash: gateHash,
  upload: {
    called: env.RELEASE_UPLOAD_CALLED === '1',
    ok: env.RELEASE_UPLOAD_OK === '1',
    exitCode: num(env.RELEASE_UPLOAD_EXIT),
    outputTail: uploadTail,
    info: uploadInfo
  }
};

fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log('MANIFEST ' + manifestPath);
NODE
}

finalize() {
  local rc=$?
  trap - EXIT
  set +e
  local upload_called=0 upload_ok=0 upload_exit="" status
  if [ -f "$UPLOAD_CALLED_FILE" ]; then upload_called=1; fi
  if [ -f "$UPLOAD_OK_FILE" ]; then upload_ok=1; fi
  if [ -f "$UPLOAD_EXIT_FILE" ]; then upload_exit="$(<"$UPLOAD_EXIT_FILE")"; fi
  if [ "$rc" -ne 0 ] && [ -z "$FAILED_STEP" ] && [ -n "$CURRENT_STEP" ]; then
    FAILED_STEP="$CURRENT_STEP"
  fi
  if [ "$upload_called" -eq 1 ] && [ "$upload_ok" -eq 1 ]; then
    status="uploaded"
  elif [ "$upload_called" -eq 1 ]; then
    status="upload_failed"
  elif [ -n "$FAILED_STEP" ] || [ "$rc" -ne 0 ]; then
    status="gates_failed"
  else
    status="gates_ok_no_upload"
  fi
  if ! write_manifest "$status"; then
    echo "WARN failed to write manifest: $MANIFEST" >&2
  fi
  rm -rf "$TMP_DIR"
  exit "$rc"
}
trap finalize EXIT

CURRENT_STEP="islogin"
if [ "${RELEASE_FORMAL:-0}" = "1" ]; then
  node -e "const fs=require('fs');const a=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));const subs=a.subpackages||a.subPackages||[];const p=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));const inc=(p.packOptions&&p.packOptions.include)||[];const pm=fs.existsSync(process.argv[3]);const rd=(x)=>fs.existsSync(x)?fs.readFileSync(x,'utf8'):'';const js=rd(process.argv[4])+rd(process.argv[5])+rd(process.argv[6]);if((a.agent&&a.agent.skills&&a.agent.skills.length)||(a.agent&&a.agent.pageMetadata)||pm||subs.some(s=>s.root==='package-ai')||inc.some(x=>String(x.value||'').indexOf('package-ai')>=0)||/onAgentHandoff/.test(js)||/takeAgentHandoff|agent-handoff/.test(js)) { console.error('formal release must not contain WeChat AI Beta agent/handoff/pageMetadata'); process.exit(1); }" "$ROOT/miniprogram/app.json" "$ROOT/project.config.json" "$ROOT/miniprogram/page-meta.json" "$ROOT/miniprogram/app.js" "$ROOT/miniprogram/pages/index/index.js" "$ROOT/miniprogram/pages/frontier/frontier.js"
fi
run_step islogin islogin_gate

CURRENT_STEP="fixture_meta"
FIXTURE_START="$(date +%s)"
if resolve_fixture \
  && DATA_TAG="$(node -e 'process.stdout.write(String(require(process.argv[1]).tag))' "$FIXTURE_JSON")" \
  && DATA_VERSION="$(node -e 'process.stdout.write(String(require(process.argv[1]).dataVersion))' "$FIXTURE_JSON")"; then
  record_gate fixture_meta pass "$(( $(date +%s) - FIXTURE_START ))" "$DATA_TAG"
else
  record_gate fixture_meta fail "$(( $(date +%s) - FIXTURE_START ))" "invalid fixture-meta.json"
  FAILED_STEP="fixture_meta"
  exit 1
fi

run_step admin_route admin_route_gate
run_step check_identity node "$ROOT/scripts/check_identity.js"
run_step check_profiles node "$ROOT/scripts/check_profiles.js"
run_step check_profile_data node "$ROOT/scripts/check_profile_data.js"
run_step check_list_price node "$ROOT/scripts/check_list_price.js"
run_step check_fixture node "$ROOT/scripts/check_fixture.js" --tag "$DATA_TAG"
run_step check_audit node "$ROOT/scripts/check_audit.js"
run_step check_cost_value node "$ROOT/scripts/check_cost_value.js"
run_step check_radar node "$ROOT/scripts/check_radar.js"
run_step check_radar_sync node "$ROOT/scripts/check_radar_sync.js"
run_step check_frontier node "$ROOT/scripts/check_frontier.js" --phase=c
run_step check_quiet_ui node "$ROOT/scripts/check_quiet_ui.js"
run_step check_superdesign_ui node "$ROOT/scripts/check_superdesign_ui.js" --self-test
run_step check_frontier_ui node "$ROOT/scripts/check_frontier_ui.js"
if [ -d "$ROOT/miniprogram/package-ai" ]; then
  run_step check_ai_skill node "$ROOT/scripts/check_ai_skill.js" --self-test
  run_step check_ai_handoff node "$ROOT/scripts/check_ai_handoff.js"
fi
run_step check_subscription_quota node "$ROOT/scripts/check_subscription_quota.js" --self-test
run_step check_frontier_revision node "$ROOT/scripts/check_frontier_revision.js"
run_step check_visual_tokens node "$ROOT/scripts/check_visual_tokens.js" --self-test
run_step check_skill_evidence node "$ROOT/scripts/check_skill_evidence.js" "$VERSION"
run_step check_product_gates node "$ROOT/scripts/check_product_gates.js" "$VERSION"

CURRENT_STEP="check_pages"
export CHECK_PAGES_COUNT_FILE="$PAGE_COUNT_FILE"
run_step check_pages check_pages_gate

CURRENT_STEP="page_count"
if [ -f "$PAGE_COUNT_FILE" ]; then
  PAGE_COUNT="$(node -e 'process.stdout.write(String(require(process.argv[1]).pages))' "$PAGE_COUNT_FILE")"
  PAGE_ERRORS="$(node -e 'process.stdout.write(String(require(process.argv[1]).errors))' "$PAGE_COUNT_FILE")"
  PAGE_OK="$(node -e 'process.stdout.write(String(require(process.argv[1]).ok))' "$PAGE_COUNT_FILE")"
else
  PAGE_COUNT=""
  PAGE_ERRORS=""
  PAGE_OK=""
fi
EXPECTED_PAGES="$(node -e 'const a=require(process.argv[1]);let n=(a.pages||[]).length;(a.subpackages||a.subPackages||[]).forEach(function(s){n+=(s.pages||[]).length});process.stdout.write(String(n))' "$ROOT/miniprogram/app.json")"
if [ "$PAGE_COUNT" = "$EXPECTED_PAGES" ] && [ "$PAGE_ERRORS" = "0" ] && [ "$PAGE_OK" = "true" ]; then
  record_gate page_count pass 0 "$PAGE_COUNT"
else
  record_gate page_count fail 0 "count/errors/ok invalid: ${PAGE_COUNT:-?}/${PAGE_ERRORS:-?}/${PAGE_OK:-?}"
  FAILED_STEP="page_count"
  exit 1
fi

run_step health_check python3 "$ROOT/scripts/health_check.py" --cloud

CURRENT_STEP="package_size"
PACKAGE_START="$(date +%s)"
if package_size_gate; then
  PACKAGE_BYTES="$(node -e 'process.stdout.write(String(require(process.argv[1]).bytes))' "$PACKAGE_JSON")"
  PACKAGE_LIMIT="$(node -e 'process.stdout.write(String(require(process.argv[1]).limit))' "$PACKAGE_JSON")"
  PACKAGE_DURATION="$(( $(date +%s) - PACKAGE_START ))"
  if [ "$PACKAGE_BYTES" -lt "$PACKAGE_LIMIT" ]; then
    record_gate package_size pass "$PACKAGE_DURATION" "$PACKAGE_BYTES/$PACKAGE_LIMIT"
  else
    record_gate package_size fail "$PACKAGE_DURATION" "$PACKAGE_BYTES >= $PACKAGE_LIMIT"
    FAILED_STEP="package_size"
    echo "FAIL main package $PACKAGE_BYTES >= $PACKAGE_LIMIT" >&2
    exit 1
  fi
else
  record_gate package_size fail 0 "compute failed"
  FAILED_STEP="package_size"
  exit 1
fi

run_step manifest manifest_gate
run_step upload do_upload
