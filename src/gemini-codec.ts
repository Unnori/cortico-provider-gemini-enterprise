/** Gemini wire codec adapted from cortico-provider-opencode (MIT). */
import type { GenerateOptions, Generation, TokenMeters } from 'cortico/core/generation.ts';
import type { Request, Response, StreamEvent } from 'cortico/protocol/open-responses/index.ts';
import { ChatResponseAssembly, type ResponseAssembly } from 'cortico/providers/transport/response-assembly.ts';
import { StreamErrorEvent } from 'cortico/providers/transport/errors.ts';
import { renderMessagesWithMedia, type CompatMediaOptions } from 'cortico/providers/transport/history.ts';
import { nativeChatInput, requestSpec, requestTools } from 'cortico/providers/transport/native-input.ts';
import { geminiThinking } from './thinking.ts';
import { SignatureStore } from './signatures.ts';
import { parseDataUrl } from './attachments.ts';

type Shape = Record<string, any>;

type Part = Record<string, unknown>;

const DEFAULT_MAX_TOKENS = 8192;

/**
 * The turn appended when history ends on a model turn. It has to be a user turn for the API to accept
 * the request; the wording keeps the nudge small and neutral so it does not steer the reply.
 */
const CONTINUE_PROMPT = '(继续。)'

function textOf(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((part) => (part && typeof part === 'object' && (part as Shape).type === 'text'
    ? String((part as Shape).text ?? '') : '')).join('');
}

/** Text and inline media parts; Gemini takes attachment bytes inline, base64 encoded. */
function partsOf(content: unknown): Part[] {
  if (typeof content === 'string') return content ? [{ text: content }] : [];
  if (!Array.isArray(content)) return [];
  const parts: Part[] = [];
  for (const part of content) {
    const value = part as Shape;
    if (value?.type === 'text' && typeof value.text === 'string' && value.text) parts.push({ text: value.text });
    else if (value?.type === 'file') {
      const data = parseDataUrl(String(value.file?.file_data ?? ''));
      if (data) parts.push({ inlineData: { mimeType: data.mime, data: data.bytes.toString('base64') } });
    }
    else if (value?.type === 'image_url') {
      const match = /^data:([^;]+);base64,(.*)$/s.exec(String(value.image_url?.url ?? ''));
      if (match) parts.push({ inlineData: { mimeType: match[1], data: match[2] } });
    }
  }
  return parts;
}

/**
 * A tool result names its function, and the call id is the only thing the framework keeps; the id → name
 * map is rebuilt from the assistant turns ahead of the results.
 */
export function buildGeminiBody(request: Request, options: GenerateOptions, media?: CompatMediaOptions, signatures?: SignatureStore): Record<string, unknown> {
  const spec = requestSpec(request, options);
  const input = nativeChatInput(request, options);
  const rendered = renderMessagesWithMedia(input, media) as Shape[];
  const names = new Map<string, string>();
  for (const message of rendered) {
    for (const call of (message.tool_calls ?? []) as Shape[]) {
      if (typeof call.id === 'string' && typeof call.function?.name === 'string') names.set(call.id, call.function.name);
    }
  }
  const system: string[] = [];
  const contents: Array<{ role: 'user' | 'model'; parts: Part[] }> = [];
  const push = (role: 'user' | 'model', parts: Part[]): void => {
    if (!parts.length) return;
    const last = contents[contents.length - 1];
    if (last && last.role === role) {
      // Gemini requires the number of functionResponse parts in a turn to equal the number of
      // functionCall parts in the preceding turn, so parallel results must share one turn. A text part
      // in that turn would break it, though, so only responses merge with responses.
      const lastIsResponse = last.parts.some((part) => 'functionResponse' in part);
      const partsAreResponses = parts.every((part) => 'functionResponse' in part);
      if (lastIsResponse && partsAreResponses) {
        last.parts.push(...parts);
        return;
      }
      // Plain text still joins a text turn, which keeps consecutive user messages together.
      if (!lastIsResponse && !parts.some((part) => 'functionResponse' in part)) {
        last.parts.push(...parts);
        return;
      }
    }
    contents.push({ role, parts });
  };
  // Core delivers external events as tool results. Keep their native media after the
  // complete response turn and before the next user/model turn, so media stays
  // with its source result and parallel functionCall/functionResponse counts match.
  let toolMedia: Part[] = [];
  const flushToolMedia = (): void => {
    if (toolMedia.length) push('user', toolMedia);
    toolMedia = [];
  };
  for (const message of rendered) {
    if (message.role !== 'tool') flushToolMedia();
    if (message.role === 'system') {
      const text = textOf(message.content);
      if (text) system.push(text);
      continue;
    }
    if (message.role === 'assistant') {
      const parts = partsOf(message.content);
      const toolCalls = (message.tool_calls ?? []) as Shape[];
      // Gemini 3+ attaches thoughtSignature to the first parallel functionCall (or per-call);
      // preserve every stored signature and only use the validator-skip fallback on the first call
      // of a turn when no call in that turn has a stored signature.
      const hasStoredSignature = Boolean(signatures)
        && toolCalls.some(call => Boolean(signatures?.get(typeof call.id === 'string' ? call.id : undefined)));
      for (let i = 0; i < toolCalls.length; i++) {
        const call = toolCalls[i];
        const callId = typeof call.id === 'string' ? call.id : undefined;
        const stored = signatures?.get(callId);
        const signature = stored ?? (!hasStoredSignature && signatures && i === 0 ? SignatureStore.SKIP : undefined);
        parts.push({
          functionCall: { name: call.function?.name, args: parseArguments(call.function?.arguments) },
          ...(signature ? { thoughtSignature: signature } : {}),
        });
      }
      push('model', parts);
      continue;
    }
    if (message.role === 'tool') {
      const name = names.get(String(message.tool_call_id ?? '')) ?? 'tool';
      push('user', [{ functionResponse: { name, response: { result: textOf(message.content) } } }]);
      toolMedia.push(...partsOf(message.content).filter((part) => 'inlineData' in part));
      continue;
    }
    push('user', partsOf(message.content));
  }
  flushToolMedia();
  // Gemini refuses a request whose last content is `model` ("Requests ending with a model turn are not
  // supported"). That happens whenever the framework sends history that ends on an assistant turn — for
  // example a round cut short after a tool call, or a turn that only pushed events. The nudge is pushed
  // as its own turn, never merged, because merging text into a response turn breaks it (see `push`).
  const tail = contents[contents.length - 1];
  if (tail && tail.role === 'model') contents.push({ role: 'user', parts: [{ text: CONTINUE_PROMPT }] });
  const body: Record<string, unknown> = { contents };

  if (system.length) body.systemInstruction = { parts: [{ text: system.join('\n\n') }] };
  const generationConfig: Record<string, unknown> = { maxOutputTokens: spec.maxTokens ?? DEFAULT_MAX_TOKENS };
  if (spec.temperature !== undefined) generationConfig.temperature = spec.temperature;
  const thinking = geminiThinking(spec);
  if (thinking) generationConfig.thinkingConfig = thinking;
  body.generationConfig = generationConfig;
  const tools = requestTools(request);
  if (tools?.length) {
    body.tools = [{ functionDeclarations: tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      parametersJsonSchema: geminiSchema(tool.parameters),
    })) }];
    if (request.tool_choice != null) {
      const choice = request.tool_choice;
      const config = typeof choice === 'string'
        ? { mode: choice === 'none' ? 'NONE' : choice === 'required' ? 'ANY' : 'AUTO' }
        : choice.type === 'function' ? { mode: 'ANY', allowedFunctionNames: [choice.name] } : undefined;
      if (!config) throw new Error('Gemini cannot map this tool_choice');
      body.toolConfig = { functionCallingConfig: config };
    }
  }
  return body;
}

/** Use the documented JSON Schema field instead of the restricted OpenAPI Schema.
 * Preserve numeric enums, refs, unions and const without changing tool argument types. */
export function geminiSchema(schema: unknown): Record<string, unknown> {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return { type: 'object', properties: {} };
  const out = structuredClone(schema) as Record<string, unknown>;
  if (out.type === 'object' && out.properties === undefined) out.properties = {};
  return out;
}

function parseArguments(raw: unknown): unknown {
  if (typeof raw !== 'string' || !raw.trim()) return {};
  try { return JSON.parse(raw); } catch { return {}; }
}

const FINISH_REASONS: Readonly<Record<string, string>> = {
  STOP: 'stop',
  MAX_TOKENS: 'length',
  CONTINUATION: 'length',
  SAFETY: 'content_filter',
  RECITATION: 'content_filter',
  BLOCKLIST: 'content_filter',
  PROHIBITED_CONTENT: 'content_filter',
  SPII: 'content_filter',
  IMAGE_SAFETY: 'content_filter',
  IMAGE_PROHIBITED_CONTENT: 'content_filter',
  IMAGE_RECITATION: 'content_filter',
};

function chatUsage(raw: Shape | null | undefined): Record<string, unknown> | undefined {
  if (!raw) return undefined;
  const number = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
  const prompt = number(raw.promptTokenCount);
  const toolUsePrompt = raw.toolUsePromptTokenCount == null ? 0 : number(raw.toolUsePromptTokenCount);
  const effectivePrompt = prompt === null || toolUsePrompt === null ? null : prompt + toolUsePrompt;
  const thoughts = number(raw.thoughtsTokenCount);
  // Implicit-presence int32 in proto3: omitted/null candidatesTokenCount means 0 when usage has prompt or thoughts.
  const candidates = raw.candidatesTokenCount == null
    ? (effectivePrompt !== null || thoughts !== null ? 0 : null)
    : number(raw.candidatesTokenCount);
  // This is an implicit-presence int32 in Google's proto: ProtoJSON omits zero and treats null as unset.
  const cached = raw.cachedContentTokenCount == null ? 0 : number(raw.cachedContentTokenCount);
  const total = number(raw.totalTokenCount);
  return {
    ...(effectivePrompt === null ? {} : { prompt_tokens: effectivePrompt }),
    ...(candidates === null ? {} : { completion_tokens: candidates + (thoughts ?? 0) }),
    ...(thoughts === null ? {} : { completion_tokens_details: { reasoning_tokens: thoughts } }),
    ...(total !== null ? { total_tokens: total }
      : effectivePrompt === null || candidates === null ? {} : { total_tokens: effectivePrompt + candidates + (thoughts ?? 0) }),
    ...(cached === null ? {} : { prompt_tokens_details: { cached_tokens: cached } }),
  };
}

/** Maps Gemini usageMetadata.trafficType to Cortico serviceTier IDs. */
export function mapTrafficTypeToServiceTier(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  switch (value) {
    case 'ON_DEMAND_PRIORITY':
      return 'priority';
    case 'ON_DEMAND':
      return 'standard';
    case 'ON_DEMAND_FLEX':
      return 'flex';
    case 'PROVISIONED_THROUGHPUT':
      return 'provisioned';
    default:
      return null;
  }
}

/** Gemini chunks translated into the Chat chunks `ChatResponseAssembly` validates. */
export class GeminiAssembly implements ResponseAssembly {
  private readonly inner: ChatResponseAssembly;
  private calls = 0;
  private readonly seenCallIds = new Set<string>();
  private finishReason: string | null = null;
  private resolvedServiceTier: string | null = null;

  constructor(request: Request, private readonly signatures?: SignatureStore) {
    this.inner = new ChatResponseAssembly(request);
  }

  feed(payload: unknown, emit: (event: StreamEvent) => void): void {
    const chunk = payload as Shape;
    if (!chunk || typeof chunk !== 'object') throw new Error('Invalid Gemini chunk');
    if (chunk.error) throw new StreamErrorEvent(JSON.stringify(chunk.error));
    if (chunk.promptFeedback?.blockReason) throw new StreamErrorEvent(`Gemini blocked prompt: ${chunk.promptFeedback.blockReason}`);
    const meta: { id?: string; model?: string } = {
      ...(typeof chunk.responseId === 'string' && chunk.responseId ? { id: chunk.responseId } : {}),
      ...(typeof chunk.modelVersion === 'string' && chunk.modelVersion ? { model: chunk.modelVersion } : {}),
    };
    const candidate = (chunk.candidates ?? [])[0] as Shape | undefined;
    const tier = mapTrafficTypeToServiceTier(chunk.usageMetadata?.trafficType);
    if (tier) this.resolvedServiceTier = tier;
    const usage = chatUsage(chunk.usageMetadata);
    if (!candidate) {
      if (usage) this.inner.feed({ ...meta, usage, choices: [{ delta: {} }] }, emit);
      return;
    }
    if (typeof candidate.finishReason === 'string' && candidate.finishReason && candidate.finishReason !== 'FINISH_REASON_UNSPECIFIED') {
      const reason = FINISH_REASONS[candidate.finishReason];
      if (!reason) throw new StreamErrorEvent(`Gemini generation ended with ${candidate.finishReason}`);
      this.finishReason = reason;
    }
    const parts = (candidate.content?.parts ?? []) as Shape[];
    for (const part of parts) {
      if (part.inlineData || part.fileData) throw new StreamErrorEvent('此 Provider 当前只接收文本与工具输出，模型返回了媒体内容。');
      if (typeof part.text === 'string' && part.text) {
        this.inner.feed({ ...meta, choices: [{ delta: part.thought === true ? { reasoning_content: part.text } : { content: part.text } }] }, emit);
      }
      if (part.functionCall) {
        const index = this.calls++;
        const upstreamId = typeof part.functionCall.id === 'string' && part.functionCall.id.trim() ? part.functionCall.id : '';
        const id = upstreamId && !this.seenCallIds.has(upstreamId) ? upstreamId : `call_${index}_${crypto.randomUUID().slice(0, 8)}`;
        this.seenCallIds.add(id);
        // Remember the signature under the id the framework will keep, so the next request can replay it.
        this.signatures?.set(id, part.thoughtSignature ?? part.functionCall?.thoughtSignature);
        this.inner.feed({
          ...meta,
          choices: [{ delta: { tool_calls: [{ index, id,
            function: { name: String(part.functionCall.name ?? ''), arguments: JSON.stringify(part.functionCall.args ?? {}) } }] } }],
        }, emit);
      }
    }
    if (this.finishReason) {
      this.inner.feed({ ...meta, ...(usage ? { usage } : {}), choices: [{ delta: {}, finish_reason: this.finishReason }] }, emit);
    } else if (usage) {
      this.inner.feed({ ...meta, usage, choices: [{ delta: {} }] }, emit);
    }
  }

  finish(emit: (event: StreamEvent) => void): Response {
    // The wrapper salvages partial text as incomplete; disconnection is not a normal stop.
    if (!this.finishReason) throw new StreamErrorEvent('Gemini stream ended without finishReason');
    return this.inner.finish(emit);
  }

  snapshot(): Response | null { return this.inner.snapshot(); }
  meters(): TokenMeters { return this.inner.meters(); }
  serviceTier(): string | null { return this.resolvedServiceTier ?? this.inner.serviceTier(); }
}

export function parseGeminiResponse(raw: unknown, request: Request, signatures?: SignatureStore): { response: Response; meters: TokenMeters; serviceTier: string | null } {
  const assembler = new GeminiAssembly(request, signatures);
  const ignore = (() => {}) as unknown as (event: StreamEvent) => void;
  assembler.feed(raw, ignore);
  const response = assembler.finish(ignore);
  return { response, meters: assembler.meters(), serviceTier: assembler.serviceTier() };
}

