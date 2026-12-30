import { useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ListFilter,
  MapPin,
  X,
} from "lucide-react";
import { money, photo } from "./shared";
import type { MemberProps } from "./memberDraft";

export function Voting({ party: e, busy, send }: MemberProps) {
  const m = e.Members[e.Me],
    n = e.Shops.length;
  const [cursor, move] = useState(Math.max(0, m.Vote - 1));
  const [under, filter] = useState(false);
  const [cheapest, sort] = useState(false);
  const compare = useRef<HTMLDialogElement>(null);
  const touch = useRef<{ x: number; y: number; id: number } | undefined>(
    undefined,
  );
  const selected = e.Shops[cursor];
  const skipped = e.Members.filter((x) => x.Skipped);
  const votes = e.Members.filter((x) => x.Vote).length;
  const count = e.Members.length - skipped.length;
  const within = e.Shops.filter((s) => s.Price <= e.Budget).length;
  const options = e.Shops.map((shop, i) => ({ shop, i })).filter(
    ({ shop }) => !under || shop.Price <= e.Budget,
  );
  if (cheapest) options.sort((a, b) => a.shop.Price - b.shop.Price);
  const flip = (step: number) => move((k) => (k + step + n) % n);
  const gap = (price: number) =>
    price > e.Budget
      ? "超预算 " + money(price - e.Budget)
      : price === e.Budget
        ? "符合预算"
        : "低于预算 " + money(e.Budget - price);
  return (
    <section
      className="member-vote"
      aria-label="餐厅投票"
      onKeyDown={(ev) => {
        if (compare.current?.open || ev.altKey || ev.metaKey || ev.ctrlKey)
          return;
        if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") {
          ev.preventDefault();
          flip(ev.key === "ArrowLeft" ? -1 : 1);
        }
      }}
    >
      <div className="member-heading">
        <h2>第 {e.Round} 轮 · 想吃哪家？</h2>
        <button
          type="button"
          className="text"
          onClick={() => compare.current?.showModal()}
        >
          <ListFilter />
          对比 {n} 家
        </button>
      </div>
      <div className="vote-progress">
        <span>
          已投票 {votes} / {count}
        </span>
        <progress value={votes} max={count} aria-label="本轮投票进度" />
      </div>
      {skipped.length > 0 && (
        <p className="member-hint">
          {m.Skipped
            ? "你已暂时跳过本轮，锁店前仍可投票。"
            : skipped.map((x) => x.Name).join("、") + " 已跳过本轮。"}
          就餐和分账资格不变。
        </p>
      )}
      <div
        className="carousel"
        onPointerDown={(ev) => {
          if (!ev.isPrimary || (ev.target as Element).closest("button")) return;
          touch.current = { x: ev.clientX, y: ev.clientY, id: ev.pointerId };
          ev.currentTarget.setPointerCapture(ev.pointerId);
        }}
        onPointerUp={(ev) => {
          const first = touch.current;
          if (!first || first.id !== ev.pointerId) return;
          touch.current = undefined;
          const dx = ev.clientX - first.x,
            dy = ev.clientY - first.y;
          if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy))
            flip(dx < 0 ? 1 : -1);
        }}
        onPointerCancel={() => (touch.current = undefined)}
      >
        <div className="shop-scene">
          <img draggable="false" src={photo(selected)} alt="餐饮场景示意" />
          <button aria-label="上一家餐厅" onClick={() => flip(-1)}>
            <ChevronLeft />
          </button>
          <button aria-label="下一家餐厅" onClick={() => flip(1)}>
            <ChevronRight />
          </button>
          <span>
            {cursor + 1} / {n}
          </span>
        </div>
        <div aria-live="polite" aria-atomic="true">
          <h2>{selected.Name}</h2>
          <div className="shop-price">
            <b>
              {money(selected.Price)}
              <span> / 人</span>
            </b>
            <span className={selected.Price > e.Budget ? "warn" : ""}>
              {gap(selected.Price)}
            </span>
          </div>
          {(selected.Place || selected.Kind) && (
            <p>
              <MapPin />
              {[selected.Kind, selected.Place].filter(Boolean).join(" · ")}
            </p>
          )}
          {selected.Note && <p>{selected.Note}</p>}
        </div>
      </div>
      <div className="shop-index" aria-label="选择餐厅">
        {e.Shops.map((s, i) => (
          <button
            key={i}
            aria-label={
              "查看第 " +
              (i + 1) +
              " 家 " +
              s.Name +
              (m.Vote === i + 1 ? "，已投票" : "")
            }
            aria-pressed={cursor === i}
            className={cursor === i ? "current-shop" : ""}
            onClick={() => move(i)}
          >
            {m.Vote === i + 1 ? <Check /> : i + 1}
          </button>
        ))}
      </div>
      {!!m.Vote && (
        <p className="my-vote">
          我的选择 · <strong>{e.Shops[m.Vote - 1].Name}</strong>
        </p>
      )}
      <div className="vote-actions">
        {!!m.Vote && (
          <button disabled={busy} onClick={() => send("vote", { Value: 0 })}>
            撤销投票
          </button>
        )}
        <button
          className="primary"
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
      </div>
      <dialog
        ref={compare}
        className="pop compare-shops"
        aria-label="对比候选餐厅"
      >
        <div className="inside">
          <div className="member-heading">
            <h2>对比候选餐厅</h2>
            <button
              className="x"
              aria-label="关闭"
              onClick={() => compare.current?.close()}
            >
              <X />
            </button>
          </div>
          <p>人均预算 {money(e.Budget)} · 选中后查看详情，投票前可再比较。</p>
          <div className="row">
            <button
              aria-pressed={under}
              className={under ? "sel" : ""}
              onClick={() => filter((v) => !v)}
            >
              预算内 {within} 家
            </button>
            <button
              aria-pressed={cheapest}
              className={cheapest ? "sel" : ""}
              onClick={() => sort((v) => !v)}
            >
              价格从低到高
            </button>
          </div>
          <div className="shop-list">
            {options.length === 0 && (
              <p className="empty">
                暂无预算内的餐厅。
                <button className="text" onClick={() => filter(false)}>
                  查看全部候选
                </button>
              </p>
            )}
            {options.map(({ shop: s, i }) => (
              <button
                key={i}
                aria-current={cursor === i}
                onClick={() => {
                  move(i);
                  compare.current?.close();
                }}
              >
                <img src={photo(s)} alt="" />
                <span>
                  <strong>{s.Name}</strong>
                  {m.Vote === i + 1 && (
                    <span className="voted-label">我的选择</span>
                  )}
                  <span>{[s.Kind, s.Place].filter(Boolean).join(" · ")}</span>
                </span>
                <span>
                  <b>{money(s.Price)}</b>
                  <span className={s.Price > e.Budget ? "warn" : ""}>
                    {gap(s.Price)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </dialog>
    </section>
  );
}
