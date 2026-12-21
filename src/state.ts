import { mkdirSync, readFileSync, renameSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

export class StateStore {
  constructor(public dir: string, public current: () => boolean = () => true) {}
  read<T>(name: string): T | undefined {
    try { return JSON.parse(readFileSync(join(this.dir, name), 'utf8')) as T; }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw new Error(`Cannot read Gemini Enterprise state: ${name}`); }
  }
  write(name: string, value: unknown, verify?: (stored: unknown) => void): void {
    if (!this.current()) throw new Error('连接已删除或更改，请重新打开。');
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    const tmp = join(this.dir, `${name}.${randomUUID()}.tmp`);
    try {
      writeFileSync(tmp, JSON.stringify(value, null, 2), { encoding: 'utf8', mode: 0o600, flag: 'wx' });
      if (verify) verify(JSON.parse(readFileSync(tmp, 'utf8')));
      renameSync(tmp, join(this.dir, name));
    } finally { rmSync(tmp, { force: true }); }
  }
  remove(name: string): void {
    if (!this.current()) throw new Error('连接已删除或更改，请重新打开。');
    rmSync(join(this.dir, name), { force: true });
  }
}

/** Until ProviderHub saves the endpoint, keep sealed credentials and cache records off disk. */
export class DraftStore extends StateStore {
  private records: Map<string, unknown> | undefined = new Map();
  get unsaved(): boolean { return this.records !== undefined; }
  override read<T>(name: string): T | undefined {
    return this.records ? this.records.get(name) as T | undefined : super.read<T>(name);
  }
  override write(name: string, value: unknown, verify?: (stored: unknown) => void): void {
    if (!this.records) return super.write(name, value, verify);
    const record = structuredClone(value);
    verify?.(record);
    this.records.set(name, record);
  }
  override remove(name: string): void {
    if (!this.records) return super.remove(name);
    this.records.delete(name);
  }
  commit(dir: string, current: () => boolean): void {
    this.dir = dir;
    this.current = current;
    for (const [name, value] of this.records!) super.write(name, value);
    this.records = undefined;
  }
}
