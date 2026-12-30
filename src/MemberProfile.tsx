import { useEffect, useState } from "react";
import {
  ArrowRight,
  Beer,
  Clock,
  CalendarDays,
  MapPin,
  Users,
  ChevronRight,
  Pencil,
} from "lucide-react";
import {
  api,
  bans,
  blank,
  explain,
  heat,
  money,
  type Party,
  type Profile,
} from "./shared";
import {
  DraftStatus,
  draftKey,
  useMemberDraft,
  type Send,
} from "./memberDraft";

function profileOf(e?: Party) {
  if (!e) return { ...blank(), early: false };
  const { Name, Heat, Drink, Leave, Note, Avoid } = e.Members[e.Me];
  return {
    Name,
    Heat: Heat || "微辣",
    Drink,
    Leave,
    Note,
    Avoid: Avoid || [],
    early: !!Leave,
  };
}

export function MemberProfile({
  party,
  code = "",
  start,
  busy,
  send,
}: {
  party?: Party;
  code?: string;
  start: string;
  busy: boolean;
  send: Send;
}) {
  const original = profileOf(party);
  const version = party?.Members[party.Me].Edits?.preferences || 0;
  const draft = useMemberDraft(
    party ? draftKey(party, "preferences") : "jlp:join:" + code,
    original,
    version,
  );
  const { value: v, patch } = draft;
  const clash = party?.Members.some(
    (m, i) =>
      i !== party.Me &&
      m.Name.trim().toLowerCase() === v.Name.trim().toLowerCase(),
  );
  const earlyError = v.early && v.Leave && v.Leave < start;
  const latest = [
    original.Name,
    original.Heat,
    ...original.Avoid,
    original.Drink ? "喝酒" : "不喝酒",
    original.Leave?.replace("T", " "),
    original.Note,
  ]
    .filter(Boolean)
    .join(" · ");
  const disabled = busy || draft.conflict || !!clash || !!earlyError;
  return (
    <section className="member-profile" id="preferences">
      <div className="member-heading">
        <h2>我的饮食偏好</h2>
        {party && <span>投票前可改</span>}
      </div>
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          if (disabled) return;
          const profile: Profile = {
            Name: v.Name.trim(),
            Heat: v.Heat,
            Drink: v.Drink,
            Leave: v.early ? v.Leave : "",
            Note: v.Note,
            Avoid: v.Avoid,
          };
          draft.submit(() =>
            send(party ? "preferences" : "join", {
              Profile: profile,
              FormVersion: version,
              Code: code,
            }),
          );
        }}
      >
        <DraftStatus draft={draft} latest={latest} />
        <div className="member-pair">
          <label>
            我的昵称
            <input
              required
              autoComplete="nickname"
              maxLength={16}
              value={v.Name}
              placeholder="怎么称呼你"
              onChange={(ev) => patch({ Name: ev.target.value })}
              aria-invalid={!!clash || undefined}
            />
          </label>
          <label>
            辣度
            <select
              value={v.Heat}
              onChange={(ev) => patch({ Heat: ev.target.value })}
            >
              {heat.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
        </div>
        {clash && (
          <p className="field-error" role="alert">
            本场已有这个昵称，请换一个。
          </p>
        )}
        <fieldset className="member-bans">
          <legend>
            忌口与过敏原 <span>可多选</span>
          </legend>
          <div>
            {bans.map((t) => (
              <button
                type="button"
                key={t}
                aria-pressed={v.Avoid.includes(t)}
                className={v.Avoid.includes(t) ? "sel" : ""}
                onClick={() =>
                  patch({
                    Avoid: v.Avoid.includes(t)
                      ? v.Avoid.filter((x) => x !== t)
                      : [...v.Avoid, t],
                  })
                }
              >
                {t}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="member-toggles">
          <label>
            <Beer />
            今晚喝酒
            <input
              type="checkbox"
              checked={v.Drink}
              onChange={(ev) => patch({ Drink: ev.target.checked })}
            />
          </label>
          <label>
            <Clock />
            提前离场
            <input
              type="checkbox"
              checked={v.early}
              onChange={(ev) => patch({ early: ev.target.checked })}
            />
          </label>
        </div>
        {v.early && (
          <label>
            预计离场时间
            <input
              type="datetime-local"
              required
              min={start}
              value={v.Leave}
              onChange={(ev) => patch({ Leave: ev.target.value })}
            />
          </label>
        )}
        {earlyError && (
          <p className="field-error" role="alert">
            离场时间不能早于开餐时间 {start.replace("T", " ")}。
          </p>
        )}
        <label>
          其他饮食要求
          <input
            value={v.Note}
            maxLength={150}
            onChange={(ev) => patch({ Note: ev.target.value })}
            placeholder="例如，蘸料单放（选填）"
          />
        </label>
        <p className="member-hint">
          {v.Drink ? "酒水默认参与均分。" : "酒水默认不计入你的账单。"}
          {v.early && " 离场后的加点自动排除。"}
        </p>
        <button className="primary full" disabled={disabled}>
          {party ? "保存偏好" : "确认加入"}
          <ArrowRight />
        </button>
      </form>
    </section>
  );
}

type Invitation = Pick<
  Party,
  "Title" | "Zone" | "Start" | "Budget" | "Stage"
> & { Count: number; Full: boolean; ID?: number; Seat?: number };
function extractCode(raw: string) {
  const text = raw.trim();
  try {
    const url = new URL(text, location.origin);
    return (url.searchParams.get("code") ?? text).trim().toUpperCase();
  } catch {
    return text.toUpperCase();
  }
}

export function Join({ send, busy }: { send: Send; busy: boolean }) {
  const [code, change] = useState(() =>
    extractCode(new URLSearchParams(location.search).get("code") || ""),
  );
  const [editing, edit] = useState(!code);
  const [result, setResult] = useState<{
    code: string;
    data?: Invitation;
    error?: string;
  }>();
  const [attempt, retry] = useState(0);
  const valid = /^[A-F0-9]{10}$/.test(code);
  const invite = result?.code === code ? result.data : undefined;
  const problem = result?.code === code ? result.error : "";
  useEffect(() => {
    if (!valid) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const data = await api<Invitation>("/invitation", { Code: code });
        if (active) setResult({ code, data });
      } catch (e) {
        if (active) setResult({ code, error: explain(e) });
      }
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [code, valid, attempt]);
  const blocked = invite && (invite.Full || invite.Stage !== "邀请");
  return (
    <div className="member-join">
      <div className="member-heading join-heading">
        <h1>加入聚会</h1>
        {!editing && invite && (
          <button type="button" className="text" onClick={() => edit(true)}>
            <Pencil />
            换邀请码
          </button>
        )}
      </div>
      {(editing || !invite) && (
        <section className="code-entry">
          <label>
            邀请码
            <input
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              value={code}
              placeholder="粘贴 10 位邀请码或邀请链接"
              onChange={(ev) => {
                const next = extractCode(ev.target.value);
                if (next === code) return;
                change(next);
                setResult(undefined);
              }}
            />
          </label>
          {code && !valid && (
            <p className="field-error">请输入 10 位邀请码或完整邀请链接。</p>
          )}
          {valid && !invite && !problem && <p role="status">正在核对邀请…</p>}
          {problem && (
            <div role="alert" className="member-retry">
              {problem}
              <button
                type="button"
                onClick={() => {
                  setResult(undefined);
                  retry((n) => n + 1);
                }}
              >
                重新核对
              </button>
            </div>
          )}
        </section>
      )}
      {invite && (
        <>
          <div className="invite-card invite-scene">
            <div className="member-heading">
              <h2>{invite.Title}</h2>
              <span>
                {invite.ID
                  ? "已加入"
                  : blocked
                    ? invite.Full
                      ? "人数已满"
                      : "已结束邀请"
                    : "正在邀请"}
              </span>
            </div>
            <p>
              <CalendarDays />
              {invite.Start.replace("T", " ")}
            </p>
            <p>
              <MapPin />
              {invite.Zone} <Users />
              {invite.Count} 人
            </p>
            <p>
              人均预算 <b>{money(invite.Budget)}</b>
            </p>
          </div>
          {invite.ID ? (
            <section>
              <h2>你已加入这场聚会</h2>
              <p>
                这个浏览器已有身份。若要让另一位朋友加入，请用无痕窗口打开邀请链接。
              </p>
              <a
                className="primary full"
                href={(invite.Seat ? "/m/" : "/host/") + invite.ID}
              >
                回到聚会
                <ChevronRight />
              </a>
            </section>
          ) : blocked ? (
            <section>
              <h2>{invite.Full ? "本场人数已满" : "本场已结束邀请"}</h2>
              <p>
                {invite.Stage === "投票"
                  ? "可以请发起人退回邀请，重新开放加入。"
                  : "请联系发起人核对邀请。"}
              </p>
              <button
                type="button"
                className="full"
                onClick={() => retry((n) => n + 1)}
              >
                重新核对邀请
              </button>
            </section>
          ) : (
            <MemberProfile
              key={code}
              code={code}
              start={invite.Start}
              busy={busy}
              send={async (op, body) => {
                const saved = await send(op, body);
                if (!saved) retry((n) => n + 1);
                return saved;
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
