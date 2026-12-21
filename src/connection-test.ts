export interface ConnectionTestResult {
  ok: true;
  model: string;
  modelVersion: string | null;
  elapsedMs: number;
  status: number | null;
  serviceTier: string | null;
  usage: {
    input: number | null;
    cached: number | null;
    output: number | null;
    thoughts: number | null;
    total: number | null;
  } | null;
}

export type TestMetadata = Pick<ConnectionTestResult, 'modelVersion' | 'usage'>;

function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

// Capture only Google's reported fields. The normalized response may echo the
// request model and folds thinking tokens into output for billing.
export function testMetadata(raw: unknown): TestMetadata {
  const data = raw as { modelVersion?: unknown; usageMetadata?: Record<string, unknown> } | null;
  const version = typeof data?.modelVersion === 'string' ? data.modelVersion.trim() : '';
  const modelVersion = /(?:^|^models\/|\/models\/)([a-zA-Z0-9][a-zA-Z0-9._@:-]{0,159})$/.exec(version)?.[1] ?? null;
  const u = data?.usageMetadata;
  const usage = {
    input: count(u?.promptTokenCount),
    cached: count(u?.cachedContentTokenCount),
    output: count(u?.candidatesTokenCount),
    thoughts: count(u?.thoughtsTokenCount),
    total: count(u?.totalTokenCount),
  };
  return { modelVersion, usage: Object.values(usage).some(value => value !== null) ? usage : null };
}
