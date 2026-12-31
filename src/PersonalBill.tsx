import { useEffect, useRef, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  History,
  ReceiptText,
  Undo2,
  X,
} from "lucide-react";
import { money, sum, type Bill } from "./shared";
import {
  draftKey,
  DraftStatus,
  useMemberDraft,
  type MemberProps,
} from "./memberDraft";

function components(b: Bill, me: number) {
  const items = b.Lines.flatMap((l, i) =>
    b.Shares[i][me] > 0
      ? [
          {
            id: String(i),
            name: l.Name,
            amount: b.Shares[i][me],
            label: "第 " + (i + 1) + " 行 · " + l.Name,
            detail: l.Units ? "个人 " + l.Weights[me] + " 份" : "参与者均分",
          },
        ]
      : [],
  );
  const choices = [
    ...items,
    { id: "service", label: "餐位及附加费", amount: b.Service[me] },
    { id: "rebate", label: "优惠及抹零", amount: -b.Rebate[me] },
    { id: "total", label: "个人应付", amount: b.Due[me] },
  ];
  return { items, choices };
}
const signed = (amount: number) =>
  (amount < 0 ? "−" : amount > 0 ? "+" : "") + money(Math.abs(amount));

function HistoryDetail({ bills, me }: { bills: Bill[]; me: number }) {
  const current = bills.at(-1)!;
  const last = bills.at(-2)!;
  const delta = current.Due[me] - last.Due[me];
  // A published revision cannot change the original receipt order.
  const changes = current.Lines.flatMap((l, i) => {
    const diff = current.Shares[i][me] - last.Shares[i][me];
    const before = last.Lines[i];
    const label = "第 " + (i + 1) + " 行 · " + (l.Name || before.Name);
    if (diff) return [{ label, diff }];
    if (!current.Shares[i][me]) return [];
    const from = before.Units ? before.Weights[me] + " 份" : "均分";
    const to = l.Units ? l.Weights[me] + " 份" : "均分";
    return from === to
      ? []
      : [{ label: label + " · " + from + " → " + to, diff: 0 }];
  });
  const service = current.Service[me] - last.Service[me],
    discount = last.Rebate[me] - current.Rebate[me];
  if (service) changes.push({ label: "餐位及附加费", diff: service });
  if (discount) changes.push({ label: "优惠及抹零", diff: discount });
  return (
    <details className="member-history">
      <summary>
        <History />
        上版 {money(last.Due[me])} ·{" "}
        {delta === 0
          ? changes.length
            ? "应付不变，明细有调整"
            : "应付不变"
          : (delta > 0 ? "增加 " : "减少 ") + money(Math.abs(delta))}
        <span>查看历次明细</span>
      </summary>
      {changes.length > 0 && (
        <div className="bill-change">
          <strong>与上版相比</strong>
          {changes.map(({ label, diff }) => (
            <div className="amount-line" key={label}>
              <span>{label}</span>
              <b>{diff ? signed(diff) : "金额不变"}</b>
            </div>
          ))}
        </div>
      )}
      {bills.slice(0, -1).map((old, k) => (
        <div className="bill-change" key={k}>
          <div className="amount-line">
            <strong>第 {k + 1} 版</strong>
            <b>{money(old.Due[me])}</b>
          </div>
          {components(old, me)
            .choices.filter((c) => c.id !== "total" && c.amount !== 0)
            .map((c) => (
              <div key={c.id} className="amount-line">
                <span>{c.label}</span>
                <span>{c.amount < 0 ? signed(c.amount) : money(c.amount)}</span>
              </div>
            ))}
        </div>
      ))}
    </details>
  );
}

type Confirmation = {
  action: "dispute" | "transfer" | "withdraw-transfer";
  snapshot: string;
};
const emptyIssue = { target: "", category: "金额不符", why: "" };

export function PersonalBill({ party: e, busy, send }: MemberProps) {
  const me = e.Me,
    m = e.Members[me],
    bills = e.Bills!,
    b = bills.at(-1)!;
  const { items, choices } = components(b, me);
  const due = b.Due[me],
    balance = due - m.Paid;
  const draft = useMemberDraft(
    draftKey(e, "dispute"),
    emptyIssue,
    bills.length,
  );
  const { value: v, patch } = draft;
  const target = choices.find((c) => c.id === v.target);
  const [method, pay] = useState("微信");
  const [request, ask] = useState<Confirmation>();
  const [changed, notify] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const snapshot = JSON.stringify([
    e.Stage,
    bills.length,
    m.Paid,
    m.Reported,
    m.Issue,
  ]);
  const action = request?.action;
  const title =
    action === "transfer"
      ? "确认已转账？"
      : action === "withdraw-transfer"
        ? "撤回转账标记？"
        : "确认发起修正";
  function confirm(action: Confirmation["action"]) {
    notify(false);
    ask({ action, snapshot });
  }
  useEffect(() => {
    if (!request) return;
    const box = dialog.current!;
    if (request.snapshot !== snapshot) {
      box.close();
      ask(undefined);
      notify(true);
    } else if (!box.open) box.showModal();
  }, [request, snapshot]);
  function close() {
    dialog.current?.close();
    ask(undefined);
  }
  function commit() {
    if (busy || !request || request.snapshot !== snapshot) return;
    close();
    if (action === "transfer")
      send("transfer", { Text: method, Previous: m.Paid });
    else if (action === "withdraw-transfer")
      send("withdraw-transfer", { Previous: m.Paid, Value: m.Reported });
    else if (target && !draft.conflict) {
      const row = Number(target.id);
      draft.submit(() =>
        send("dispute", {
          Target: Number.isInteger(row) ? "line" : target.id,
          Index: Number.isInteger(row) ? row : 0,
          Text: v.category + " · " + v.why.trim(),
        }),
      );
    }
  }
  const summary =
    balance < 0
      ? "待退款"
      : balance === 0
        ? "已结清"
        : m.Reported
          ? "等待发起人核实"
          : "待支付";
  return (
    <section className="personal-bill">
      <div className="personal-total">
        <div className="member-heading">
          <h2>
            <ReceiptText />
            个人凭证 · 第 {bills.length} 版
          </h2>
          <span>{m.Issue ? "异议处理中" : summary}</span>
        </div>
        <div className="total-number">
          应付 <strong>{money(due)}</strong>
        </div>
        <div className="amount-line">
          <span>已收 {money(m.Paid)}</span>
          {balance !== 0 && (
            <b>
              {balance < 0 ? <ArrowDownRight /> : <ArrowUpRight />}
              {balance < 0 ? "应退 " : "还需支付 "}
              {money(Math.abs(balance))}
            </b>
          )}
        </div>
      </div>
      {changed && (
        <p className="member-conflict" role="alert">
          你的账单或收款状态已变化，请核对后重新确认。
        </p>
      )}
      {m.Issue && (
        <div className="member-conflict">
          <strong>等待处理</strong>
          <p>{m.Issue}</p>
        </div>
      )}
      {m.Reply && <p className="member-hint">发起人回复 · {m.Reply}</p>}
      {m.NeedsReview && e.Stage === "结算" && (
        <div className="member-conflict" role="status">
          <strong>第 {bills.length} 版明细待复核</strong>
          <p>
            {balance === 0 ? "款项已结清，无需再次付款。" : ""}
            请核对变化的项目，确认账单或提出异议。
          </p>
        </div>
      )}
      {bills.length > 1 && <HistoryDetail bills={bills} me={me} />}
      <div className="member-heading bill-heading">
        <h2>我的明细</h2>
        <span>餐品小计 {money(sum(items.map((l) => l.amount)))}</span>
      </div>
      {items.length === 0 && (
        <p className="member-hint">本版没有计入你的菜品，请核对下方费用。</p>
      )}
      {items.map((l) => (
        <div key={l.id} className="amount-line bill-item">
          <div>
            <strong>{l.name}</strong>
            <p>
              第 {Number(l.id) + 1} 行 · {l.detail} · 共{" "}
              {money(b.Lines[Number(l.id)].Amount)}
            </p>
          </div>
          <b>{money(l.amount)}</b>
        </div>
      ))}
      <div className="bill-extra">
        <div className="amount-line">
          <span>餐位及附加费</span>
          <b>{signed(b.Service[me])}</b>
        </div>
        <div className="amount-line">
          <span>优惠及抹零</span>
          <b>{signed(-b.Rebate[me])}</b>
        </div>
        {b.Lucky === me + 1 && (
          <p>
            {b.Stamp} · 已含尾差 {signed(b.Adjust?.[me] || 0)}
          </p>
        )}
        {b.Note && <p>收款说明 · {b.Note}</p>}
      </div>
      {e.Stage === "结算" && !m.Issue && (
        <>
          {(balance !== 0 || m.NeedsReview) && (
            <div className="bill-actions">
              {balance > 0 && !m.Reported && (
                <label>
                  转账方式
                  <select
                    value={method}
                    onChange={(ev) => pay(ev.target.value)}
                  >
                    {["微信", "支付宝", "现金"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
              )}
              <button
                className={m.NeedsReview ? "primary full" : "full"}
                disabled={busy || m.Confirmed}
                onClick={() => send("confirm")}
              >
                {m.Confirmed ? "已确认" : "确认账单"}
              </button>
            </div>
          )}
          {balance > 0 &&
            (!m.Reported ? (
              <>
                <button
                  className="primary full"
                  disabled={busy}
                  onClick={() => confirm("transfer")}
                >
                  标记已转账 {money(balance)}
                </button>
                <p className="local-action">
                  仅记录线下付款状态，不会发起真实支付。
                </p>
              </>
            ) : (
              <div className="member-hint reported">
                <div>
                  <strong>已提交，等待确认到账</strong>
                  <p>
                    {m.Method} · {money(m.Reported - m.Paid)}
                  </p>
                </div>
                <button
                  type="button"
                  className="text"
                  disabled={busy}
                  onClick={() => confirm("withdraw-transfer")}
                >
                  <Undo2 />
                  撤回标记
                </button>
              </div>
            ))}
          <details className="member-issue" open={draft.changed || undefined}>
            <summary>对明细有异议</summary>
            <form
              onSubmit={(ev) => {
                ev.preventDefault();
                if (target && !draft.conflict && !busy && v.why.trim())
                  confirm("dispute");
              }}
            >
              <DraftStatus
                draft={{ ...draft, rebase: () => draft.rebase({ target: "" }) }}
                label="账单已更新，请重新选择明细"
                keep="保留说明并重选"
                latest={"第 " + bills.length + " 版 · 个人应付 " + money(due)}
              />
              <label>
                消费明细
                <select
                  required
                  value={target ? v.target : ""}
                  onChange={(ev) => patch({ target: ev.target.value })}
                >
                  <option value="">请选择</option>
                  {choices.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.label} ·{" "}
                      {x.amount < 0 ? signed(x.amount) : money(x.amount)}
                    </option>
                  ))}
                </select>
              </label>
              {target && (
                <p className="member-hint">
                  该项个人分摊{" "}
                  {target.amount < 0
                    ? signed(target.amount)
                    : money(target.amount)}
                </p>
              )}
              <label>
                异议类型
                <select
                  value={v.category}
                  onChange={(ev) => patch({ category: ev.target.value })}
                >
                  {["金额不符", "没有参与", "份数有误", "优惠遗漏", "其他"].map(
                    (t) => (
                      <option key={t}>{t}</option>
                    ),
                  )}
                </select>
              </label>
              <label>
                异议说明
                <textarea
                  required
                  rows={3}
                  maxLength={280}
                  value={v.why}
                  onChange={(ev) => patch({ why: ev.target.value })}
                />
              </label>
              <button
                className="full"
                disabled={busy || draft.conflict || !target || !v.why.trim()}
              >
                提交异议
              </button>
            </form>
          </details>
        </>
      )}
      <dialog
        ref={dialog}
        className="pop"
        aria-label={title}
        onCancel={() => ask(undefined)}
      >
        {request && (
          <div className="inside">
            <div className="member-heading">
              <h2>{title}</h2>
              <button className="x" aria-label="关闭" onClick={close}>
                <X />
              </button>
            </div>
            {action === "dispute" ? (
              <>
                <p>只有发起人会看到这条反馈。</p>
                <div className="chat">
                  <strong>
                    {m.Name} · {target?.label}　{target && money(target.amount)}
                  </strong>
                  <p>
                    {v.category} · {v.why}
                  </p>
                </div>
                <p>提交后需等待发起人核对，处理前不能归档。</p>
              </>
            ) : (
              <>
                <p>
                  {action === "transfer"
                    ? "请确认已将下列金额转给发起人。聚乐拼不会执行真实转账。"
                    : "只撤回本次标记，已登记的实收金额不变。实际转账不会被退回。"}
                </p>
                <div className="callout green">
                  {m.Name} · {action === "transfer" ? method : m.Method} ·{" "}
                  {money(balance)}
                </div>
              </>
            )}
            <div className="foot">
              <button onClick={close}>取消</button>
              <button
                className="primary"
                disabled={busy || request.snapshot !== snapshot}
                onClick={commit}
              >
                {action === "transfer"
                  ? "确认标记已付"
                  : action === "withdraw-transfer"
                    ? "确认撤回"
                    : "提交并查看修正"}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </section>
  );
}

export function Review({ party, busy, send }: MemberProps) {
  const m = party.Members[party.Me];
  const version = m.Edits?.review || 0;
  const draft = useMemberDraft(
    draftKey(party, "review"),
    { stars: m.Stars || 5, text: m.Review },
    version,
  );
  const { value: v, patch } = draft;
  return (
    <section className="party-review">
      <div className="member-heading">
        <h2>聚餐评价</h2>
        {!!m.Stars && <span>已评价 · {m.Stars} 星</span>}
      </div>
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          draft.submit(() =>
            send("review", {
              Value: v.stars,
              Text: v.text.trim(),
              FormVersion: version,
            }),
          );
        }}
      >
        <DraftStatus draft={draft} latest={m.Stars + " 星 · " + m.Review} />
        <label>
          满意度
          <select
            value={v.stars}
            onChange={(ev) => patch({ stars: Number(ev.target.value) })}
          >
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {n} 星
              </option>
            ))}
          </select>
        </label>
        <label>
          用餐感受
          <textarea
            rows={3}
            maxLength={300}
            value={v.text}
            onChange={(ev) => patch({ text: ev.target.value })}
          />
        </label>
        <button className="primary full" disabled={busy || draft.conflict}>
          保存评价
        </button>
      </form>
    </section>
  );
}
