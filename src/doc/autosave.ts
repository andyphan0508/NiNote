import { api, isCmdError } from '../lib/ipc';
import type { CmdError, SaveResult } from '../lib/types';

export type SaveState = 'clean' | 'dirty' | 'saving' | 'conflict' | 'error';

export interface Autosaver {
  readonly state: SaveState;
  change(content: string): void;
  flush(): Promise<void>;
  keepMine(): Promise<void>;
  rebase(hash: string): void;
  dispose(): void;
}

const toErr = (e: unknown): CmdError =>
  isCmdError(e) ? e : { code: 'io', message: String(e), diskHash: null };

export function createAutosaver(o: {
  docId: number;
  baseHash: string;
  delayMs?: number; // default 800
  onState(s: SaveState, err?: CmdError): void;
  onSaved?(r: SaveResult): void; // optional extra: lets the owner track the disk hash
}): Autosaver {
  const delay = o.delayMs ?? 800;
  let base = o.baseHash;
  let latest = '';
  let dirty = false;
  let state: SaveState = 'clean';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inflight: Promise<void> | null = null;
  let gen = 0; // bumped by rebase/keepMine: stale in-flight results are dropped
  let disposed = false;

  const set = (s: SaveState, err?: CmdError) => {
    state = s;
    o.onState(s, err);
  };

  // Single in-flight loop: edits made while saving are saved next, on the new base hash.
  const run = async () => {
    while (dirty && state !== 'conflict' && !disposed) {
      const g = gen;
      const content = latest;
      dirty = false;
      set('saving');
      try {
        const r = await api.docSave(o.docId, content, base);
        if (g !== gen) return;
        base = r.hash;
        o.onSaved?.(r);
      } catch (e) {
        if (g !== gen) return;
        dirty = true;
        const err = toErr(e);
        set(err.code === 'conflict' ? 'conflict' : 'error', err);
        return;
      }
    }
    if (state === 'saving') set(dirty ? 'dirty' : 'clean');
  };
  const save = () => (inflight ??= run().finally(() => (inflight = null)));

  return {
    get state() {
      return state;
    },
    change(content) {
      latest = content;
      dirty = true;
      clearTimeout(timer);
      if (state === 'conflict' || disposed) return;
      if (state !== 'saving' && state !== 'dirty') set('dirty');
      timer = setTimeout(() => void save(), delay);
    },
    async flush() {
      clearTimeout(timer);
      if (inflight) return inflight;
      if (dirty && state !== 'conflict') return save();
    },
    async keepMine() {
      clearTimeout(timer);
      await inflight;
      const g = ++gen;
      set('saving');
      try {
        const r = await api.docSave(o.docId, latest, null);
        if (g !== gen) return;
        base = r.hash;
        dirty = false;
        o.onSaved?.(r);
        set('clean');
      } catch (e) {
        if (g === gen) set('error', toErr(e));
      }
    },
    rebase(hash) {
      clearTimeout(timer);
      gen++;
      base = hash;
      dirty = false;
      set('clean');
    },
    dispose() {
      disposed = true;
      clearTimeout(timer);
    },
  };
}
