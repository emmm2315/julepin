import Suggestions from "./Suggestions";
import { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import { Soup, Check, MapPin, ArrowRight } from "lucide-react";
import {
  api,
  explain,
  id,
  money,
  heat,
  bans,
  blank,
  photo,
  type Party,
  type Profile,
} from "./shared";
function Member() {
  const [e, set] = useState<Party>(),
    [profile, edit] = useState<Profile>(blank),
    [code, setCode] = useState(
      new URLSearchParams(location.search).get("code") || "",
    ),
    [err, error] = useState(""),
    [busy, lock] = useState(false),
    [notice, note] = useState(""),
    [early, toggle] = useState(false),
    [line, choose] = useState(""),
    [why, reason] = useState(""),
    [method, pay] = useState("微信"),
    [stars, rate] = useState(5),
    [review, write] = useState(""),
    [cursor, move] = useState(0);
  const [invite, setInvite] = useState<{
    Title: string;
    Zone: string;
    Budget: number;
    Start: string;
    Stage: string;
    Count: number;
  }>();
  const [lookup, setLookup] = useState("");
  const [category, setCategory] = useState("金额不符");
  useEffect(() => {
    if (id) return;
    setInvite(undefined);
    setLookup("");
    if (!/^[0-9a-f]{10}$/i.test(code)) {
      if (code) setLookup("请输入 10 位邀请码或完整邀请链接");
      return;
    }
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const data = await api<NonNullable<typeof invite>>("/invitation", {
          Code: code,
        });
        if (active) setInvite(data);
      } catch (err) {
        if (active) setLookup(String(err));
      }
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [code]);
  const confirmBox = useRef<HTMLDialogElement>(null);
  const [dialog, showDialog] = useState("");
  function ask(name: string) {
    showDialog(name);
    confirmBox.current?.showModal();
  }

  const start = useRef(0);
  const me = e?.Me ?? 0,
    m = e?.Members[me],
    b = e?.Bills?.at(-1);
  const previous = e?.Bills?.at(-2);
  useEffect(() => {
    if (confirmBox.current?.open) {
      confirmBox.current.close();
      error("你的账单或收款状态已变化，请核对后重新确认。");
    }
  }, [e?.Stage, e?.Bills?.length, m?.Paid, m?.Issue, m?.Reported]);
  useEffect(() => {
    choose("");
    reason("");
  }, [e?.Bills?.length]);
  async function load(initial = false) {
    try {
      const v = await api("/" + id);
      set((old) => (old && old.Revision >= v.Revision ? old : v));
      if (initial) {
        const p = v.Members[v.Me];
        edit({ ...p, Avoid: p.Avoid || [] });
        toggle(!!p.Leave);
        write(p.Review);
        rate(p.Stars || 5);
      }
      if (initial) error("");
    } catch (ex) {
      error(explain(ex));
    }
  }
  useEffect(() => {
    if (!id) return;
    load(true);
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, 3500);
    return () => clearInterval(timer);
  }, []);
  async function send(op: string, body: object = {}) {
    if (busy) return;
    lock(true);
    error("");
    try {
      const v = await api(id ? "/" + id + "/" + op : "/join", {
        Revision: e?.Revision,
        Round: e?.Round,
        Version: e?.Bills?.length || 0,
        ...body,
      });
      if (!id) {
        location.replace("/m/" + v.ID);
        return;
      }
      set(v);
      note("已保存");
      setTimeout(() => note(""), 2200);
    } catch (ex) {
      error(explain(ex));
    } finally {
      lock(false);
    }
  }
  const patch = (v: Partial<Profile>) => edit({ ...profile, ...v });
  const shop = e?.Shops?.[cursor] || e?.Shops?.[0];
  const flip = (n: number) => {
    if (e?.Shops) move((c) => (c + n + e.Shops.length) % e.Shops.length);
  };
  useEffect(() => {
    if (e?.Stage !== "投票") return;
    function key(ev: KeyboardEvent) {
      if (ev.key === "ArrowLeft") flip(-1);
      if (ev.key === "ArrowRight") flip(1);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [e?.Round]);
  useEffect(() => move(0), [e?.Round]);
  return (
    <>
      <header>
        <div className="wrap bar">
          <a className="logo" href="/host">
            <i>
              <Soup />
            </i>
            聚乐拼
          </a>
          <a className="end" href={id && me === 0 ? "/host/" + id : "/host"}>
            {id && me === 0 ? "返回工作台" : "我的聚会"}
          </a>
        </div>
      </header>
      <main className="wrap mobile">
        <dialog
          ref={confirmBox}
          className="pop"
          aria-label={dialog === "transfer" ? "确认已转账" : "确认发起修正"}
        >
          {b && m && (
            <div className="inside">
              <div className="row">
                <h2>
                  {dialog === "transfer" ? "确认已转账？" : "确认发起修正"}
                </h2>
                <button
                  className="x end"
                  aria-label="关闭"
                  onClick={() => confirmBox.current?.close()}
                >
                  ×
                </button>
              </div>
              {dialog === "transfer" ? (
                <>
                  <p>这里只更新聚乐拼中的付款记录，不会执行真实转账。</p>
                  <div className="callout green">
                    {m.Name} · {method} · {money(b.Due[me] - m.Paid)}
                    <p>请确认已经转给发起人。</p>
                  </div>
                </>
              ) : (
                <>
                  <p>只有发起人会看到这条反馈，其他成员暂时不会收到消息。</p>
                  <div className="chat">
                    <strong>
                      {m.Name} · {b.Lines[Number(line)]?.Name}　
                      {money(b.Shares[Number(line)]?.[me] || 0)}
                    </strong>
                    <p>
                      {category} · {why}
                    </p>
                  </div>
                  <p>提交后由发起人在分账工作台核对，再生成新账单。</p>
                </>
              )}
              <div className="foot">
                <button onClick={() => confirmBox.current?.close()}>
                  取消
                </button>
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => {
                    confirmBox.current?.close();
                    if (dialog === "transfer")
                      send("transfer", { Text: method });
                    else
                      send("dispute", {
                        Index: Number(line),
                        Text: category + " · " + why.trim(),
                      });
                  }}
                >
                  {dialog === "transfer" ? "确认标记已付" : "提交并查看修正"}
                </button>
              </div>
            </div>
          )}
        </dialog>
        {err && (
          <div className="alert" role="alert">
            {err}
            <button onClick={() => (id ? load(true) : error(""))}>
              {id ? "重试" : "关闭"}
            </button>
          </div>
        )}
        {notice && <div className="toast">{notice}</div>}
        {e && m ? (
          <div className="title">
            <div>
              <h1>{e.Title}</h1>
              <p>
                {e.Start.replace("T", " ")} · {e.Zone} · 预算 {money(e.Budget)}
                /人
              </p>
              <p>{e.Note}</p>
              <p>
                {m.Name} · {e.Members.length} 人 · {e.Stage}
              </p>
            </div>
          </div>
        ) : (
          !id && <h1>加入聚会</h1>
        )}
        {(!id || e?.Stage === "邀请") && (
          <form
            onSubmit={(ev) => {
              ev.preventDefault();
              send("preferences", {
                Code: code,
                Profile: { ...profile, Leave: early ? profile.Leave : "" },
              });
            }}
          >
            <section>
              <h2>我的饮食偏好</h2>
              {!id && (
                <label>
                  邀请码
                  <input
                    required
                    pattern="[A-Fa-f0-9]{10}"
                    value={code}
                    onChange={(ev) => {
                      const s = ev.target.value;
                      setCode(
                        (s.split("code=").at(-1) || "")
                          .split(/[&#]/)[0]
                          .trim()
                          .toUpperCase(),
                      );
                    }}
                    placeholder="粘贴邀请码或邀请链接"
                  />
                </label>
              )}
              {lookup && <p className="field-error">{lookup}</p>}
              {invite && (
                <div className="invite-card">
                  <strong>{invite.Title}</strong>
                  <p>
                    {invite.Start.replace("T", " ")} · {invite.Zone}
                  </p>
                  <p>
                    {invite.Count} 人 · 人均预算 {money(invite.Budget)} ·{" "}
                    {invite.Stage === "邀请" ? "正在邀请" : "已结束邀请"}
                  </p>
                </div>
              )}
              <label>
                我的昵称
                <input
                  required
                  maxLength={16}
                  value={profile.Name}
                  onChange={(ev) => patch({ Name: ev.target.value })}
                />
              </label>
              <label>忌口与过敏原</label>
              <div className="row">
                {bans.map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={profile.Avoid.includes(t) ? "sel" : ""}
                    onClick={() =>
                      patch({
                        Avoid: profile.Avoid.includes(t)
                          ? profile.Avoid.filter((x) => x !== t)
                          : [...profile.Avoid, t],
                      })
                    }
                  >
                    {t}
                  </button>
                ))}
              </div>
              <label>
                辣度
                <select
                  value={profile.Heat}
                  onChange={(ev) => patch({ Heat: ev.target.value })}
                >
                  {heat.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label className="row">
                <input
                  type="checkbox"
                  checked={profile.Drink}
                  onChange={(ev) => patch({ Drink: ev.target.checked })}
                />
                今晚喝酒
              </label>
              <label className="row">
                <input
                  type="checkbox"
                  checked={early}
                  onChange={(ev) => toggle(ev.target.checked)}
                />
                提前离场
              </label>
              {early && (
                <input
                  required
                  type="datetime-local"
                  aria-label="预计离场时间"
                  min={e?.Start || invite?.Start}
                  value={profile.Leave}
                  onChange={(ev) => patch({ Leave: ev.target.value })}
                />
              )}
              <label>
                其他饮食要求
                <input
                  value={profile.Note}
                  maxLength={150}
                  onChange={(ev) => patch({ Note: ev.target.value })}
                />
              </label>
              <div className="tip">
                {profile.Drink
                  ? "酒水默认参与均分，分账时可按份调整。"
                  : "酒水不计入你的账单。"}
                {early && profile.Leave && " 离场后加点的菜将自动排除。"}
              </div>
              <button className="primary full" disabled={busy}>
                {id ? "保存偏好" : "确认加入"}
                <ArrowRight />
              </button>
              {!!id && <p>等待发起人开始投票，本页会自动更新。</p>}
            </section>
          </form>
        )}
        {e && m && ["邀请", "点菜"].includes(e.Stage) && (
          <Suggestions
            key={e.Stage}
            member={m}
            dish={e.Stage === "点菜"}
            busy={busy}
            send={send}
          />
        )}
        {e && m && e.Stage === "投票" && shop && (
          <section>
            <h2>第 {e.Round} 轮 · 想吃哪家？</h2>
            <p>
              已投票 {e.Members.filter((x) => x.Vote).length} /{" "}
              {e.Members.filter((x) => !x.Skipped).length} · 左右滑动查看餐厅
            </p>
            {e.Members.some((x) => x.Skipped) && (
              <p className="tip">
                {m.Skipped
                  ? "你已暂时跳过本轮，锁店前仍可投票。"
                  : e.Members.filter((x) => x.Skipped)
                      .map((x) => x.Name)
                      .join("、") + " 已跳过本轮。"}
                就餐和分账资格不变。
              </p>
            )}
            <div
              className="carousel"
              onPointerDown={(ev) => {
                start.current = ev.clientX;
                ev.currentTarget.setPointerCapture(ev.pointerId);
              }}
              onPointerUp={(ev) => {
                const dx = ev.clientX - start.current;
                if (Math.abs(dx) > 40) flip(dx < 0 ? 1 : -1);
              }}
            >
              <img draggable="false" src={photo(shop)} alt="餐饮场景示意" />
              <h2>{shop.Name}</h2>
              <p>
                {shop.Kind} · {money(shop.Price)}/人
              </p>
              <p>
                <MapPin />
                {shop.Place}
              </p>
              <p>{shop.Note}</p>
            </div>
            <div className="segments">
              {e.Shops.map((s, i) => (
                <button
                  key={i}
                  className={cursor === i ? "on" : ""}
                  onClick={() => move(i)}
                >
                  {i + 1} {m.Vote === i + 1 && "✓"}
                </button>
              ))}
            </div>
            <button
              className="primary full"
              disabled={busy || m.Vote === cursor + 1}
              onClick={() => send("vote", { Value: cursor + 1 })}
            >
              <Check />
              {m.Vote === cursor + 1
                ? "已选这家"
                : m.Vote
                  ? "改投这家"
                  : "投给这家"}
            </button>
            {!!m.Vote && (
              <button
                className="full"
                disabled={busy}
                onClick={() => send("vote", { Value: 0 })}
              >
                撤销投票
              </button>
            )}
          </section>
        )}
        {e && e.Shops && !["邀请", "投票"].includes(e.Stage) && (
          <section>
            <h2>{e.Shops[e.Winner].Name}</h2>
            <p>
              {e.Shops[e.Winner].Place}　{e.Booking}
            </p>
            {e.Members.some((x) => x.Skipped) && (
              <p>
                本轮未投票 ·{" "}
                {e.Members.filter((x) => x.Skipped)
                  .map((x) => x.Name)
                  .join("、")}
                ，仍参与就餐。
              </p>
            )}
            {!b && <p>正在{e.Stage}，账单发布后可在这里核对。</p>}
          </section>
        )}
        {e && b && m && (
          <>
            <section>
              <h2>个人凭证 · 第 {e.Bills?.length} 版</h2>
              {b.Lines.map(
                (l, i) =>
                  b.Shares[i][me] > 0 && (
                    <div key={i} className="entry">
                      <div>
                        {l.Name}
                        <p>
                          共 {money(l.Amount)} ·{" "}
                          {l.Units
                            ? "按份分配，个人 " + l.Weights[me] + " 份"
                            : "参与者均分"}
                        </p>
                      </div>
                      <b className="end">{money(b.Shares[i][me])}</b>
                    </div>
                  ),
              )}
              <p>
                餐位及附加费 {money(b.Service[me])} · 优惠及抹零 −
                {money(b.Rebate[me])}
              </p>
              <h1>应付 {money(b.Due[me])}</h1>
              {b.Lucky === me + 1 && (
                <small>
                  {b.Stamp} · 已含尾差 {money(b.Adjust?.[me] || 0)}
                </small>
              )}
              {previous && (
                <div className="invite-card">
                  上版 {money(previous.Due[me])} ·{" "}
                  {previous.Due[me] > b.Due[me] ? "减少" : "增加"}{" "}
                  {money(Math.abs(previous.Due[me] - b.Due[me]))}
                  <details>
                    <summary>查看历次明细</summary>
                    {e.Bills?.slice(0, -1).map((old, k) => (
                      <div key={k}>
                        <strong>
                          第 {k + 1} 版 · {money(old.Due[me])}
                        </strong>
                        {old.Lines.map(
                          (l, j) =>
                            old.Shares[j][me] > 0 && (
                              <p key={j}>
                                {l.Name} · {money(old.Shares[j][me])}
                              </p>
                            ),
                        )}
                      </div>
                    ))}
                  </details>
                </div>
              )}
              {m.Paid === b.Due[me] && <p className="tip">已结清</p>}
              <p>
                已收 {money(m.Paid)}　{b.Note}
              </p>
              {m.Reply && <p className="tip">发起人回复 · {m.Reply}</p>}
              {e.Stage === "结算" &&
                (m.Issue ? (
                  <p className="warn">等待处理 · {m.Issue}</p>
                ) : (
                  <>
                    {m.Paid !== b.Due[me] && (
                      <>
                        <button
                          className="full"
                          disabled={busy || m.Confirmed}
                          onClick={() => send("confirm")}
                        >
                          {m.Confirmed ? "已确认" : "确认账单"}
                        </button>
                        {m.Paid > b.Due[me] ? (
                          <p>待退款 {money(m.Paid - b.Due[me])}</p>
                        ) : (
                          <form
                            onSubmit={(ev) => {
                              ev.preventDefault();
                              ask("transfer");
                            }}
                          >
                            <label>
                              转账方式
                              <select
                                value={method}
                                onChange={(ev) => pay(ev.target.value)}
                              >
                                <option>微信</option>
                                <option>支付宝</option>
                                <option>现金</option>
                              </select>
                            </label>
                            <button
                              className="primary full"
                              disabled={busy || !!m.Reported}
                            >
                              {m.Reported
                                ? "已提交，等待确认到账"
                                : "标记已转账 " + money(b.Due[me] - m.Paid)}
                            </button>
                            <p>仅记录状态，不会发起真实支付。</p>
                          </form>
                        )}
                      </>
                    )}
                    <details>
                      <summary>对明细有异议</summary>
                      <form
                        onSubmit={(ev) => {
                          ev.preventDefault();
                          ask("dispute");
                        }}
                      >
                        <label>
                          消费明细
                          <select
                            required
                            value={line}
                            onChange={(ev) => choose(ev.target.value)}
                          >
                            <option value="">请选择</option>
                            {b.Lines.map(
                              (l, i) =>
                                b.Shares[i][me] > 0 && (
                                  <option key={i} value={i}>
                                    {l.Name}
                                  </option>
                                ),
                            )}
                          </select>
                        </label>
                        {line !== "" && b.Lines[Number(line)] && (
                          <p className="tip">
                            该项个人分摊 {money(b.Shares[Number(line)][me])}
                          </p>
                        )}
                        <label>
                          异议类型
                          <select
                            value={category}
                            onChange={(ev) => setCategory(ev.target.value)}
                          >
                            {[
                              "金额不符",
                              "没有参与",
                              "份数有误",
                              "优惠遗漏",
                              "其他",
                            ].map((t) => (
                              <option key={t}>{t}</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          异议说明
                          <textarea
                            required
                            maxLength={280}
                            value={why}
                            onChange={(ev) => reason(ev.target.value)}
                          />
                        </label>
                        <button disabled={busy}>提交异议</button>
                      </form>
                    </details>
                  </>
                ))}
            </section>
            {e.Stage === "归档" && (
              <section>
                <h2>聚餐评价</h2>
                <form
                  onSubmit={(ev) => {
                    ev.preventDefault();
                    send("review", { Value: stars, Text: review });
                  }}
                >
                  <label>
                    满意度
                    <select
                      value={stars}
                      onChange={(ev) => rate(Number(ev.target.value))}
                    >
                      {[5, 4, 3, 2, 1].map((v) => (
                        <option key={v} value={v}>
                          {v} 星
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    用餐感受
                    <textarea
                      value={review}
                      maxLength={300}
                      onChange={(ev) => write(ev.target.value)}
                    />
                  </label>
                  <button className="primary full" disabled={busy}>
                    保存评价
                  </button>
                </form>
              </section>
            )}
          </>
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("app")!).render(<Member />);
