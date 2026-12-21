import { describe, expect, it } from 'vitest';
import { GoogleCloud, projectId, platformOrigin } from '../src/cloud.ts';
import { DEFAULT_FAILOVER_LOCATIONS, PRESET_LOCATIONS, PRESET_LOCATION_IDS, failoverCandidates, locationId } from '../src/locations.ts';

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const auth = { accessToken: async () => 'fixture-token' };

describe('Google Cloud setup', () => {
  it('filters active projects server-side, paginates, and omits Content-Type on GET', async () => {
    const urls: string[] = [];
    const contentTypes: Array<string | undefined> = [];
    const cloud = new GoogleCloud(auth, async (url, init) => {
      urls.push(String(url));
      contentTypes.push((init?.headers as Record<string, string> | undefined)?.['Content-Type']);
      return new URL(String(url)).searchParams.has('pageToken')
        ? json({ projects: [{ projectId: 'project-two', name: 'projects/2', state: 'ACTIVE' }, { projectId: 'deleted', state: 'DELETE_REQUESTED' }] })
        : json({ projects: [{ projectId: 'project-one', name: 'projects/1', state: 'ACTIVE', displayName: 'One' }], nextPageToken: 'next' });
    });
    expect((await cloud.projects()).map(project => project.projectId)).toEqual(['project-one', 'project-two']);
    expect(new URL(urls[0]).searchParams.get('query')).toBe('state:ACTIVE');
    expect(contentTypes).toEqual([undefined, undefined]);
  });

  it('waits for project creation and returns the created project', async () => {
    const cloud = new GoogleCloud(auth, async (_url, init) => init?.method === 'POST'
      ? json({ name: 'operations/create-fixture' })
      : json({ done: true, response: { projectId: 'project-one', displayName: 'One', name: 'projects/1' } }), async () => {});
    expect(await cloud.createProject('project-one', 'One')).toMatchObject({ projectId: 'project-one' });
  });

  it('associates billing before enabling Agent Platform API and waits for enable completion', async () => {
    const changes: string[] = [];
    const cloud = new GoogleCloud(auth, async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path.endsWith('billingInfo') && init?.method === 'GET') return json({ billingEnabled: false });
      if (init?.method === 'PUT') { changes.push('billing'); return json({ billingEnabled: true }); }
      if (path.endsWith(':enable')) { changes.push('enable'); return json({ name: 'operations/enable-fixture' }); }
      return json({ done: true, response: {} });
    }, async () => {});
    const states: string[] = [];
    await cloud.setup('project-one', 'billingAccounts/AAAAAA-BBBBBB-CCCCCC', state => states.push(state));
    expect(changes).toEqual(['billing', 'enable']);
    expect(states.at(-1)).toContain('已启用');
  });

  it('allows replacing a disabled billing account while refusing to replace an enabled one', async () => {
    const putAccounts: string[] = [];
    const relinkCloud = new GoogleCloud(auth, async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path.endsWith('billingInfo') && init?.method === 'GET') {
        return json({ billingEnabled: false, billingAccountName: 'billingAccounts/CLOSED-OLD' });
      }
      if (init?.method === 'PUT') {
        putAccounts.push(JSON.parse(String(init.body)).billingAccountName);
        return json({ billingEnabled: true });
      }
      if (path.endsWith(':enable')) return json({ name: 'operations/enable-fixture' });
      return json({ done: true, response: {} });
    }, async () => {});
    await relinkCloud.setup('project-one', 'billingAccounts/OPEN-NEW', () => {});
    expect(putAccounts).toEqual(['billingAccounts/OPEN-NEW']);

    const activeCloud = new GoogleCloud(auth, async () => json({ billingEnabled: true, billingAccountName: 'billingAccounts/AAAAAA' }));
    await expect(activeCloud.setup('project-one', 'billingAccounts/BBBBBB', () => {})).rejects.toThrow('不更换');
    await expect(activeCloud.waitOperation('https://serviceusage.googleapis.com', 'v1', { done: true, error: { message: 'permission denied' } })).rejects.toThrow('permission denied');
  });

  it('accepts two-digit GCP regions and rejects unsafe destinations before fetching', async () => {
    let requests = 0;
    const cloud = new GoogleCloud(auth, async () => { requests++; return json({}); });
    await expect(cloud.json('https://aiplatform.googleapis.com.evil.test/')).rejects.toThrow('Untrusted');
    await expect(cloud.json('https://aiplatform.googleapis.com@evil.test/')).rejects.toThrow('Untrusted');
    await expect(cloud.json('https://us-aiplatform.googleapis.com/')).rejects.toThrow('Untrusted');
    await expect(cloud.json('https://eu-aiplatform.googleapis.com/')).rejects.toThrow('Untrusted');
    expect(() => projectId('../project')).toThrow();
    expect(() => platformOrigin('global/../')).toThrow();
    expect(platformOrigin('global')).toBe('https://aiplatform.googleapis.com');
    expect(platformOrigin('us')).toBe('https://aiplatform.us.rep.googleapis.com');
    expect(platformOrigin('eu')).toBe('https://aiplatform.eu.rep.googleapis.com');
    expect(locationId('europe-west10')).toBe('europe-west10');
    expect(platformOrigin('europe-west12')).toBe('https://europe-west12-aiplatform.googleapis.com');
    await expect(cloud.json('https://aiplatform.us.rep.googleapis.com/v1beta1/publishers/google/models')).resolves.toEqual({});
    await expect(cloud.json('https://europe-west10-aiplatform.googleapis.com/v1beta1/publishers/google/models')).resolves.toEqual({});
    expect(requests).toBe(2);
  });

  it('provides preset locations and builds deduplicated failover chains', () => {
    expect(PRESET_LOCATIONS.length).toBeGreaterThan(20);
    expect(PRESET_LOCATION_IDS).toContain('global');
    expect(PRESET_LOCATION_IDS).toContain('europe-west10');
    expect(PRESET_LOCATION_IDS).toContain('europe-west12');
    expect(DEFAULT_FAILOVER_LOCATIONS).toEqual(['global', 'us', 'eu']);
    expect(failoverCandidates('global')).toEqual([...DEFAULT_FAILOVER_LOCATIONS]);
    expect(failoverCandidates('asia-northeast1')).toEqual(['asia-northeast1', ...DEFAULT_FAILOVER_LOCATIONS]);
    expect(failoverCandidates('us-central1', ['us-central1', 'global', 'europe-west10', 'global'])).toEqual(['us-central1', 'global', 'europe-west10']);
  });

  it('reads billing account details and rejects malformed billing account names', async () => {
    const cloud = new GoogleCloud(auth, async () => json({
      name: 'billingAccounts/012345-6789AB-CDEF01',
      displayName: 'Personal GCP Billing',
      open: true,
      currencyCode: 'USD',
    }));
    await expect(cloud.billingAccount('billingAccounts/012345-6789AB-CDEF01')).resolves.toEqual({
      name: 'billingAccounts/012345-6789AB-CDEF01',
      displayName: 'Personal GCP Billing',
      open: true,
      currencyCode: 'USD',
    });
    await expect(cloud.billingAccount('../bad')).rejects.toThrow('Invalid billing account');
  });

  it('refreshes a rejected token once and redacts it from API errors', async () => {
    let requests = 0;
    const cloud = new GoogleCloud(auth, async () => ++requests === 1 ? json({}, 401) : json({ error: { message: 'fixture-token forbidden' } }, 403));
    await expect(cloud.projects()).rejects.toThrow('[redacted] forbidden');
    expect(requests).toBe(2);
  });
});
