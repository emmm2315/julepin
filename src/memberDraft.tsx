import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { refreshFieldErrors } from "./forms";
import { AlertCircle, Check, RotateCcw } from "lucide-react";
import type { Party } from "./shared";

export type Send = (action: string, body?: object) => Promise<boolean>;
export type MemberProps = { party: Party; busy: boolean; send: Send };
export const draftKey = (e: Party, name: string) =>
  "jlp:member:" + e.ID + ":" + e.Me + ":" + name;

type Entry<T> = { value: T; version: number };
function read<T extends object>(key: string, original: T): Entry<T> | null {
  try {
    const cached = JSON.parse(sessionStorage.getItem(key) || "null");
    if (!Number.isInteger(cached?.version) || !cached.value) return null;
    for (const k of Object.keys(original) as (keyof T)[]) {
      const v = cached.value[k];
      if (
        Array.isArray(original[k])
          ? !Array.isArray(v) || v.some((x: unknown) => typeof x !== "string")
          : typeof v !== typeof original[k]
      )
        return null;
    }
    return cached;
  } catch {
    return null;
  }
}

// The parent mounts each editor with its own key, only after loading the
// matching event. Unrelated polling updates never re-initialize a dirty form.
export function useMemberDraft<T extends object>(
  key: string,
  original: T,
  version: number,
) {
  const [entry, setEntry] = useState(() => read(key, original));
  const current = useRef(entry);
  const [restored, restore] = useState(!!entry);
  const [temporary, warn] = useState(false);
  const equal = (v: T) => JSON.stringify(v) === JSON.stringify(original);
  const value = entry?.value ?? original;
  const changed = !!entry && !equal(value);
  const conflict = changed && entry.version !== version;
  function save(next: Entry<T> | null) {
    current.current = next;
    setEntry(next);
    restore(false);
    try {
      if (next) sessionStorage.setItem(key, JSON.stringify(next));
      else sessionStorage.removeItem(key);
      warn(false);
    } catch {
      warn(true);
    }
  }
  function patch(partial: Partial<T>) {
    const updated = { ...(current.current?.value ?? original), ...partial };
    save(
      equal(updated)
        ? null
        : { value: updated, version: current.current?.version ?? version },
    );
  }
  function rebase(partial?: Partial<T>) {
    save({ value: { ...value, ...partial }, version });
  }
  function reset() {
    save(null);
  }
  useLayoutEffect(() => {
    if (!entry) refreshFieldErrors();
  }, [entry, version]);
  // A lost response may be followed by a poll containing the same edit.
  useEffect(() => {
    if (entry && !changed && entry === current.current) reset();
  }, [entry, changed]);
  async function submit(operation: () => Promise<boolean>) {
    if (conflict) return;
    const sent = current.current;
    if ((await operation()) && current.current === sent) reset();
  }
  return {
    value,
    changed,
    version,
    patch,
    submit,
    conflict,
    rebase,
    reset,
    restored,
    temporary,
  };
}

type State = {
  changed: boolean;
  conflict: boolean;
  temporary: boolean;
  restored: boolean;
  reset: () => void;
  rebase: () => void;
};
export function DraftStatus({
  draft,
  latest,
  keep = "保留本页内容",
  label = "另一窗口更新了这份表单",
}: {
  draft: State;
  latest: string;
  keep?: string;
  label?: string;
}) {
  if (!draft.changed) return null;
  if (draft.conflict)
    return (
      <div className="member-conflict" role="alert">
        <strong>
          <AlertCircle />
          {label}
        </strong>
        <p>最新内容　{latest}</p>
        <p>本页输入仍保留在表单中。选择保留后，需要再次提交。</p>
        <div className="row">
          <button type="button" onClick={draft.reset}>
            采用最新内容
          </button>
          <button
            className="primary"
            type="button"
            onClick={() => draft.rebase()}
          >
            {keep}
          </button>
        </div>
      </div>
    );
  return (
    <div className="member-draft" role="status">
      <span>
        <Check />
        {draft.temporary
          ? "仅保留至刷新前"
          : draft.restored
            ? "已恢复本页草稿"
            : "本页已暂存，尚未提交"}
      </span>
      <button type="button" className="text" onClick={draft.reset}>
        <RotateCcw />
        重置
      </button>
    </div>
  );
}
