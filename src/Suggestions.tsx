import { useState } from "react";
import type { Member } from "./shared";
type Props = {
  member: Member;
  dish: boolean;
  busy: boolean;
  send: (op: string, body: object) => Promise<void>;
};
export default function Suggestions({ member, dish, busy, send }: Props) {
  const old = dish ? member.Wish : member.Nomination;
  const [name, setName] = useState(old?.Name || ""),
    [price, setPrice] = useState(
      String(
        ((dish ? member.Wish?.Amount : member.Nomination?.Price) || 0) / 100 ||
          "",
      ),
    ),
    [qty, setQty] = useState(member.Wish?.Qty || 1),
    [place, setPlace] = useState(member.Nomination?.Place || ""),
    [kind, setKind] = useState(
      dish ? member.Wish?.Kind || "菜品" : member.Nomination?.Kind || "",
    ),
    [note, setNote] = useState(old?.Note || "");
  return (
    <section>
      <h2>{dish ? "我的点菜心愿" : "我来提名餐厅"}</h2>
      <p>
        {old
          ? "已提交 " + old.Name + "，再次提交会更新建议。"
          : "每人可提交一条建议，由发起人确认采用。"}
      </p>
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          const item = { Name: name.trim(), Kind: kind, Note: note };
          const cents = Math.round(Number(price) * 100);
          send(
            dish ? "wish" : "nominate",
            dish
              ? { Order: [{ ...item, Amount: cents, Qty: qty }] }
              : { Shops: [{ ...item, Price: cents, Place: place }] },
          );
        }}
      >
        <label>
          {dish ? "菜名" : "餐厅名称"}
          <input
            required
            maxLength={32}
            value={name}
            onChange={(ev) => setName(ev.target.value)}
          />
        </label>
        {dish ? (
          <>
            <label>
              想点几份
              <input
                type="number"
                min="1"
                max="99"
                required
                value={qty || ""}
                onChange={(ev) => setQty(Number(ev.target.value))}
              />
            </label>
            <label>
              分类
              <select value={kind} onChange={(ev) => setKind(ev.target.value)}>
                {["菜品", "主食", "酒水", "饮料", "其他"].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          </>
        ) : (
          <>
            <label>
              地址
              <input
                value={place}
                onChange={(ev) => setPlace(ev.target.value)}
                maxLength={80}
              />
            </label>
            <label>
              菜系
              <input
                value={kind}
                onChange={(ev) => setKind(ev.target.value)}
                maxLength={30}
              />
            </label>
          </>
        )}
        <label>
          {dish ? "预计单价（元，选填）" : "人均（元）"}
          <input
            required={!dish}
            type="number"
            step=".01"
            min=".01"
            max="100000"
            value={price}
            onChange={(ev) => setPrice(ev.target.value)}
          />
        </label>
        <label>
          {dish ? "做法与备注" : "推荐理由"}
          <textarea
            value={note}
            onChange={(ev) => setNote(ev.target.value)}
            maxLength={150}
          />
        </label>
        <button disabled={busy} className="primary full">
          {dish ? "提交点菜心愿" : "提交餐厅提名"}
        </button>
      </form>
    </section>
  );
}
