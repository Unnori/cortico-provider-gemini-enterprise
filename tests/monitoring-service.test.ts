import { describe, expect, it } from 'vitest';
import { GoogleCloud } from '../src/cloud.ts';

const SERVICE_URL =
  'https://serviceusage.googleapis.com/v1/projects/test-project/services/monitoring.googleapis.com';
const ENABLE_URL = `${SERVICE_URL}:enable`;
const OP_URL = 'https://serviceusage.googleapis.com/v1/operations/abc';

type Step = Response | (() => Response);

const serviceRes = (state: 'ENABLED' | 'DISABLED') =>
  Response.json({
    name: 'projects/123/services/monitoring.googleapis.com',
    parent: 'projects/123',
    state,
  });

const deniedRes = () =>
  Response.json(
    { error: { code: 403, status: 'PERMISSION_DENIED', message: 'Permission denied' } },
    { status: 403 },
  );

function setup(steps: Step[]) {
  const calls: string[] = [];
  const cloud = new GoogleCloud(
    { accessToken: async () => 'fixture' },
    async (url: string | URL | Request, init?: RequestInit) => {
      const href = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
      calls.push(`${(init?.method ?? 'GET').toUpperCase()} ${href}`);
      const next = steps.shift();
      if (!next) throw new Error(`Unexpected request: ${calls[calls.length - 1]}`);
      return typeof next === 'function' ? next() : next;
    },
    async () => {},
  );
  return { cloud, calls };
}

describe('GoogleCloud.enableMonitoring', () => {
  it('never follows untrusted operation paths or resubmits on lost operation receipts', async () => {
    const { cloud, calls } = setup([serviceRes('DISABLED'), Response.json({ name: 'operations/../projects' })]);
    expect(await cloud.enableMonitoring('test-project', () => true)).toBe('pending');
    expect(calls).toEqual([`GET ${SERVICE_URL}`, `POST ${ENABLE_URL}`]);
  });

  it('polls a dotted service operation ID on the Service Usage host', async () => {
    const name = 'operations/acf.p2-123_fixture';
    const { cloud, calls } = setup([serviceRes('DISABLED'), Response.json({ name }),
      Response.json({ name, done: true }), serviceRes('ENABLED')]);
    expect(await cloud.enableMonitoring('test-project', () => true)).toBe('enabled');
    expect(calls[2]).toBe(`GET https://serviceusage.googleapis.com/v1/${name}`);
  });

  it('blocks a changed parent before POST', async () => {
    const { cloud, calls } = setup([serviceRes('DISABLED')]);
    expect(await cloud.enableMonitoring('test-project', () => true, 'projects/789')).toBe('stale');
    expect(calls).toEqual([`GET ${SERVICE_URL}`]);
  });

  it('keeps billing and model status when monitoring cannot be checked', async () => {
    const cloud = new GoogleCloud({ accessToken: async () => 'fixture' }, async input => {
      if (String(input).endsWith('/billingInfo')) return Response.json({ billingEnabled: true });
      if (String(input).endsWith('/aiplatform.googleapis.com')) return Response.json({ state: 'ENABLED' });
      return deniedRes();
    });
    expect(await cloud.check('test-project')).toEqual({ billingEnabled: true, apiEnabled: true, monitoring: 'permission' });
  });

  it('rechecks the selected project before retrying with a refreshed access token', async () => {
    let valid = true;
    const writes: string[] = [];
    const cloud = new GoogleCloud({ accessToken: async refresh => {
      if (refresh) valid = false;
      return 'fixture';
    } }, async (input, init) => {
      if (init?.method === 'GET') return serviceRes('DISABLED');
      writes.push(String(input));
      return Response.json({}, { status: 401 });
    });
    expect(await cloud.enableMonitoring('test-project', () => valid)).toBe('stale');
    expect(writes).toEqual([ENABLE_URL]);
  });

  it.each([[7, 'permission'], [8, 'throttled'], [13, 'failed']])('classifies operation failure %s', async (code, expected) => {
    const { cloud, calls } = setup([serviceRes('DISABLED'), Response.json({ done: true, error: { code, message: 'secret' } })]);
    expect(await cloud.enableMonitoring('test-project', () => true)).toBe(expected);
    expect(calls).toEqual([`GET ${SERVICE_URL}`, `POST ${ENABLE_URL}`]);
  });

  it('returns already when monitoring is already enabled', async () => {
    const { cloud, calls } = setup([serviceRes('ENABLED')]);
    await expect(cloud.enableMonitoring('test-project', () => true)).resolves.toBe('already');
    expect(calls).toEqual([`GET ${SERVICE_URL}`]);
  });

  it('enables monitoring, polls operation, and verifies enabled state', async () => {
    const { cloud, calls } = setup([
      serviceRes('DISABLED'),
      Response.json({ name: 'operations/abc' }),
      Response.json({ done: true, response: {} }),
      serviceRes('ENABLED'),
    ]);
    await expect(cloud.enableMonitoring('test-project', () => true)).resolves.toBe('enabled');
    expect(calls).toEqual([
      `GET ${SERVICE_URL}`,
      `POST ${ENABLE_URL}`,
      `GET ${OP_URL}`,
      `GET ${SERVICE_URL}`,
    ]);
  });

  it('returns pending when verification still reports disabled', async () => {
    const { cloud, calls } = setup([
      serviceRes('DISABLED'),
      Response.json({ name: 'operations/abc' }),
      Response.json({ done: true, response: {} }),
      serviceRes('DISABLED'),
    ]);
    await expect(cloud.enableMonitoring('test-project', () => true)).resolves.toBe('pending');
    expect(calls).toEqual([
      `GET ${SERVICE_URL}`,
      `POST ${ENABLE_URL}`,
      `GET ${OP_URL}`,
      `GET ${SERVICE_URL}`,
    ]);
  });

  it('returns permission when preflight GET gets 403 PERMISSION_DENIED', async () => {
    const { cloud, calls } = setup([deniedRes()]);
    await expect(cloud.enableMonitoring('test-project', () => true)).resolves.toBe('permission');
    expect(calls).toEqual([`GET ${SERVICE_URL}`]);
  });

  it('returns permission when POST enable gets 403 PERMISSION_DENIED', async () => {
    const { cloud, calls } = setup([serviceRes('DISABLED'), deniedRes()]);
    await expect(cloud.enableMonitoring('test-project', () => true)).resolves.toBe('permission');
    expect(calls).toEqual([`GET ${SERVICE_URL}`, `POST ${ENABLE_URL}`]);
  });

  it('returns stale and skips POST if validator turns false after preflight GET', async () => {
    let valid = true;
    const { cloud, calls } = setup([() => ((valid = false), serviceRes('DISABLED'))]);
    await expect(cloud.enableMonitoring('test-project', () => valid)).resolves.toBe('stale');
    expect(calls).toEqual([`GET ${SERVICE_URL}`]);
  });
});
