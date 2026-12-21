import { isUtf8 } from 'node:buffer';
import type { GenerateOptions } from 'cortico/core/generation.ts';
import type { Request } from 'cortico/protocol/open-responses/index.ts';
import { requestContext } from 'cortico/providers/transport/native-input.ts';
import { attachmentWindow } from './attachment-window.ts';
import { canonicalMime, inputProfile } from './catalog.ts';

export const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024;
export const MAX_REQUEST_MEDIA_BYTES = 128 * 1024 * 1024;
export interface MediaPolicy {
  model: string; images?: boolean; audio?: boolean; video?: boolean; files?: boolean;
  modalities?: readonly string[];
  read(handle: string): Buffer | null;
}
type Part = Record<string, any>;
export function accepts(policy: Omit<MediaPolicy, 'read'>, value: string): boolean {
  const mime = canonicalMime(value);
  const enabled = mime.startsWith('image/') ? policy.images : mime.startsWith('audio/') ? policy.audio : mime.startsWith('video/') ? policy.video : policy.files;
  if (enabled === false) return false;
  return inputProfile(policy.model, policy.modalities).input.includes(mime);
}
export function parseDataUrl(value: string): { mime: string; bytes: Buffer } | null {
  if (value.length > Math.ceil(MAX_ATTACHMENT_BYTES / 3) * 4 + 256) return null;
  const match = /^data:([^;,]+);base64,([a-z\d+/]*={0,2})$/i.exec(value);
  if (!match || match[2].length % 4 === 1) return null;
  return { mime: canonicalMime(match[1]), bytes: Buffer.from(match[2], 'base64') };
}
function checkBytes(bytes: Buffer, mime: string): void {
  const head = bytes.toString('latin1', 0, 16);
  const good = mime === 'application/pdf' ? head.startsWith('%PDF-')
    : mime === 'image/png' ? head.startsWith('\x89PNG\r\n\x1a\n')
    : mime === 'image/jpeg' ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
    : mime === 'image/webp' ? head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP'
    : mime === 'text/plain' ? isUtf8(bytes) : true;
  if (!good) throw new Error(`附件字节与声明格式不符：${mime}`);
}
/** Lift blob bytes into native parts without mutating the stored conversation. */
export function prepareAttachments(request: Request, options: GenerateOptions, policy: MediaPolicy): GenerateOptions {
  let total = 0;
  const admit = (bytes: Buffer, claimed: string, filename?: string): Part => {
    const mime = canonicalMime(claimed);
    if (!accepts(policy, mime)) throw new Error(`当前模型未声明支持或已关闭此附件格式：${mime}。请更换模型或移除附件。`);
    if (!bytes.length || bytes.length > MAX_ATTACHMENT_BYTES) throw new Error('单附件须大于 0 且不超过 50 MiB。');
    total += bytes.length;
    if (total > MAX_REQUEST_MEDIA_BYTES) throw new Error('本次请求的附件总量超过 128 MiB。');
    checkBytes(bytes, mime);
    const data = `data:${mime};base64,${bytes.toString('base64')}`;
    return mime.startsWith('image/') ? { type: 'input_image', image_url: data }
      : { type: 'input_file', filename: filename ?? 'attachment', file_data: data };
  };
  const history = requestContext(request, options);
  const from = attachmentWindow(history);
  const historical = (name: string): Part => ({ type: 'input_text', text: `[Previous attachment: ${name}; original omitted. Reattach to inspect the original.]` });
  const context = history.map((record, index) => {
    const item = record.item;
    if (item.type !== 'message' && item.type !== 'function_call_output') return record;
    const field = item.type === 'message' ? 'content' : 'output';
    const content = item.type === 'message' ? item.content : item.output;
    if (!record.context.blobs?.length && (!Array.isArray(content) || !content.some(part => ['input_image', 'input_file', 'input_audio', 'input_video'].includes(part.type)))) return record;
    const parts: Part[] = typeof content === 'string' ? [{ type: 'input_text', text: content }] : (content ?? []).map(raw => {
      const part = raw as Part;
      if (!['input_image', 'input_file', 'input_audio', 'input_video'].includes(part.type)) return part;
      if (index < from) return historical(String(part.filename ?? part.type));
      const url = part.image_url ?? part.file_data ?? part.video_url;
      const data = typeof url === 'string' ? parseDataUrl(url) : part.type === 'input_audio' && part.input_audio?.data
        ? parseDataUrl(`data:audio/${part.input_audio.format};base64,${part.input_audio.data}`) : null;
      if (!data) throw new Error('无法读取原生附件；请由 World 提供 blob 字节或 Base64 data URL。');
      return admit(data.bytes, data.mime, part.filename);
    });
    for (const ref of record.context.blobs ?? []) {
      if (ref.fallbackText && !parts.some(part => part.text === ref.fallbackText)) parts.push({ type: 'input_text', text: ref.fallbackText });
      if (index < from) { parts.push(historical(ref.name ?? ref.mime)); continue; }
      const bytes = policy.read(ref.handle);
      if (!bytes) throw new Error(`无法读取附件：${ref.name ?? ref.mime}`);
      parts.push(admit(bytes, ref.mime, ref.name));
    }
    return { ...record, item: { ...item, [field]: parts } as typeof item, context: { ...record.context, blobs: [] } };
  });
  return { ...options, context };
}
