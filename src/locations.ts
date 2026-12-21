export interface PresetLocation {
  readonly id: string;
  readonly labelZh: string;
  readonly labelEn: string;
  readonly group: 'global' | 'multi' | 'americas' | 'europe' | 'apac' | 'me';
}

export const LOCATION_PATTERN = /^(global|us|eu|[a-z]+(?:-[a-z]+)+\d+)$/;
export const REGIONAL_HOST_PATTERN = /^(?:aiplatform\.(?:us|eu)\.rep\.googleapis\.com|[a-z]+(?:-[a-z]+)+\d+-aiplatform\.googleapis\.com)$/;

export const PRESET_LOCATIONS: readonly PresetLocation[] = [
  { id: 'global', labelZh: 'global · 全球路由（推荐，可用性最高、全球标准价）', labelEn: 'global · Global endpoint (recommended, highest availability)', group: 'global' },
  { id: 'us', labelZh: 'us · 美国多区域（数据驻留美国）', labelEn: 'us · United States multi-region', group: 'multi' },
  { id: 'eu', labelZh: 'eu · 欧盟多区域（数据驻留欧盟）', labelEn: 'eu · European Union multi-region', group: 'multi' },
  { id: 'us-central1', labelZh: 'us-central1 · 美国中北部（爱荷华）', labelEn: 'us-central1 · Iowa, USA', group: 'americas' },
  { id: 'us-east1', labelZh: 'us-east1 · 美国东部（南卡罗来纳）', labelEn: 'us-east1 · South Carolina, USA', group: 'americas' },
  { id: 'us-east4', labelZh: 'us-east4 · 美国东部（北弗吉尼亚）', labelEn: 'us-east4 · Northern Virginia, USA', group: 'americas' },
  { id: 'us-east5', labelZh: 'us-east5 · 美国东部（俄亥俄）', labelEn: 'us-east5 · Columbus, Ohio, USA', group: 'americas' },
  { id: 'us-south1', labelZh: 'us-south1 · 美国南部（达拉斯）', labelEn: 'us-south1 · Dallas, Texas, USA', group: 'americas' },
  { id: 'us-west1', labelZh: 'us-west1 · 美国西部（俄勒冈）', labelEn: 'us-west1 · Oregon, USA', group: 'americas' },
  { id: 'us-west4', labelZh: 'us-west4 · 美国西部（拉斯维加斯）', labelEn: 'us-west4 · Las Vegas, Nevada, USA', group: 'americas' },
  { id: 'northamerica-northeast1', labelZh: 'northamerica-northeast1 · 加拿大（蒙特利尔）', labelEn: 'northamerica-northeast1 · Montreal, Canada', group: 'americas' },
  { id: 'southamerica-east1', labelZh: 'southamerica-east1 · 巴西（圣保罗）', labelEn: 'southamerica-east1 · Sao Paulo, Brazil', group: 'americas' },
  { id: 'europe-west1', labelZh: 'europe-west1 · 比利时', labelEn: 'europe-west1 · Belgium', group: 'europe' },
  { id: 'europe-west2', labelZh: 'europe-west2 · 英国（伦敦）', labelEn: 'europe-west2 · London, UK', group: 'europe' },
  { id: 'europe-west3', labelZh: 'europe-west3 · 德国（法兰克福）', labelEn: 'europe-west3 · Frankfurt, Germany', group: 'europe' },
  { id: 'europe-west4', labelZh: 'europe-west4 · 荷兰', labelEn: 'europe-west4 · Netherlands', group: 'europe' },
  { id: 'europe-west8', labelZh: 'europe-west8 · 意大利（米兰）', labelEn: 'europe-west8 · Milan, Italy', group: 'europe' },
  { id: 'europe-west9', labelZh: 'europe-west9 · 法国（巴黎）', labelEn: 'europe-west9 · Paris, France', group: 'europe' },
  { id: 'europe-west10', labelZh: 'europe-west10 · 德国（柏林）', labelEn: 'europe-west10 · Berlin, Germany', group: 'europe' },
  { id: 'europe-west12', labelZh: 'europe-west12 · 意大利（都灵）', labelEn: 'europe-west12 · Turin, Italy', group: 'europe' },
  { id: 'europe-north1', labelZh: 'europe-north1 · 芬兰', labelEn: 'europe-north1 · Finland', group: 'europe' },
  { id: 'europe-central2', labelZh: 'europe-central2 · 波兰（华沙）', labelEn: 'europe-central2 · Warsaw, Poland', group: 'europe' },
  { id: 'europe-southwest1', labelZh: 'europe-southwest1 · 西班牙（马德里）', labelEn: 'europe-southwest1 · Madrid, Spain', group: 'europe' },
  { id: 'asia-northeast1', labelZh: 'asia-northeast1 · 日本（东京）', labelEn: 'asia-northeast1 · Tokyo, Japan', group: 'apac' },
  { id: 'asia-northeast3', labelZh: 'asia-northeast3 · 韩国（首尔）', labelEn: 'asia-northeast3 · Seoul, South Korea', group: 'apac' },
  { id: 'asia-east1', labelZh: 'asia-east1 · 中国台湾', labelEn: 'asia-east1 · Taiwan', group: 'apac' },
  { id: 'asia-southeast1', labelZh: 'asia-southeast1 · 新加坡', labelEn: 'asia-southeast1 · Singapore', group: 'apac' },
  { id: 'asia-south1', labelZh: 'asia-south1 · 印度（孟买）', labelEn: 'asia-south1 · Mumbai, India', group: 'apac' },
  { id: 'australia-southeast1', labelZh: 'australia-southeast1 · 澳大利亚（悉尼）', labelEn: 'australia-southeast1 · Sydney, Australia', group: 'apac' },
  { id: 'me-central1', labelZh: 'me-central1 · 卡塔尔（多哈）', labelEn: 'me-central1 · Doha, Qatar', group: 'me' },
  { id: 'me-central2', labelZh: 'me-central2 · 沙特（达曼）', labelEn: 'me-central2 · Dammam, Saudi Arabia', group: 'me' },
  { id: 'me-west1', labelZh: 'me-west1 · 以色列（特拉维夫）', labelEn: 'me-west1 · Tel Aviv, Israel', group: 'me' },
] as const;

export const PRESET_LOCATION_IDS: readonly string[] = PRESET_LOCATIONS.map(item => item.id);

/** Default high-availability failover chain when 429 cross-region failover is enabled without a custom list. */
export const MULTI_REGION_LOCATIONS = ['global', 'us', 'eu'] as const;
export const DEFAULT_FAILOVER_LOCATIONS: readonly string[] = [...MULTI_REGION_LOCATIONS];

export function isMultiRegionLocation(location: string): boolean {
  return location === 'global' || location === 'us' || location === 'eu';
}

export function locationId(value: unknown): string {
  if (typeof value !== 'string' || !LOCATION_PATTERN.test(value)) {
    throw new Error('Invalid Gemini Enterprise Agent Platform location');
  }
  return value;
}

export function platformOrigin(location: string): string {
  const valid = locationId(location);
  if (valid === 'global') return 'https://aiplatform.googleapis.com';
  if (valid === 'us' || valid === 'eu') return `https://aiplatform.${valid}.rep.googleapis.com`;
  return `https://${valid}-aiplatform.googleapis.com`;
}

export function parseFailoverLocations(value: unknown): string[] {
  if (!Array.isArray(value)) throw new Error('failoverLocations must be an array of location IDs');
  if (value.length > PRESET_LOCATIONS.length) throw new Error('Too many failover locations');
  const unique: string[] = [];
  for (const item of value) {
    const id = locationId(item);
    if (!unique.includes(id)) unique.push(id);
  }
  return unique;
}

/** Ordered unique candidate locations starting with the configured primary location. */
export function failoverCandidates(primary: string, configured?: unknown, supported?: readonly string[] | null): string[] {
  const first = locationId(primary);
  const pool = Array.isArray(configured) && configured.length > 0
    ? parseFailoverLocations(configured)
    : DEFAULT_FAILOVER_LOCATIONS.filter(id => !supported || supported.includes(id));
  const result = [first];
  for (const candidate of pool) {
    if (!result.includes(candidate)) result.push(candidate);
  }
  return result;
}
