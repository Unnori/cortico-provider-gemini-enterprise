import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./release.mjs', import.meta.url));
const name = 'cortico-provider-gemini-enterprise';
const integrity = `sha512-${createHash('sha512').update('archive').digest('base64')}`;

function run({ version = '0.3.0', tag = `v${version}`, event = 'push', status = 200,
  digest = integrity, mode = 'preflight', hidden = false, extra = false } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'release-test-'));
  try {
    const output = join(cwd, 'outputs');
    mkdirSync(join(cwd, 'npm-package'));
    writeFileSync(join(cwd, 'package.json'), JSON.stringify({ name, version, private: hidden }));
    writeFileSync(join(cwd, 'npm-package', `${name}-${version}.tgz`), 'archive');
    if (extra) writeFileSync(join(cwd, 'npm-package', 'other.tgz'), 'other');
    writeFileSync(join(cwd, 'registry.mjs'), `
      globalThis.fetch = async url => {
        if (url !== 'https://registry.npmjs.org/${name}/${version}') throw Error('Wrong registry path');
        return Response.json(${JSON.stringify({ name, version, dist: { integrity: digest } })}, { status: ${status} });
      };
    `);
    const result = spawnSync(process.execPath, ['--import', './registry.mjs', script, mode], {
      cwd, encoding: 'utf8', env: { ...process.env, GITHUB_OUTPUT: output, GITHUB_EVENT_NAME: event,
        GITHUB_REF: `refs/tags/${tag}`, GITHUB_REPOSITORY: `Unnori/${name}` },
    });
    assert.ifError(result.error);
    const publish = existsSync(output) && readFileSync(output, 'utf8').trim() === 'publish=true';
    if (result.status !== 0) assert.equal(publish, false);
    return result.status !== 0 ? 'blocked' : publish ? 'publish' : 'verified';
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

test('bootstrap and dispatch cannot publish an absent version', () => {
  assert.equal(run({ status: 404 }), 'blocked');
  assert.equal(run({ status: 404, version: '0.3.1', event: 'workflow_dispatch' }), 'blocked');
  assert.equal(run({ status: 404, version: '0.3.1' }), 'publish');
});
test('matching retries skip publication; confirmation requires the same bytes', () => {
  assert.equal(run(), 'verified');
  assert.equal(run({ mode: 'confirm' }), 'verified');
  assert.equal(run({ mode: 'confirm', digest: 'sha512-different' }), 'blocked');
  assert.equal(run({ mode: 'confirm', status: 503 }), 'blocked');
});
test('private, malformed and ambiguous releases stop before publication', () => {
  for (const option of [{ hidden: true }, { extra: true }, { tag: 'v0.3.2' }, { status: 403 }, { status: 500 }])
    assert.equal(run({ version: '0.3.1', status: 404, ...option }), 'blocked');
});
