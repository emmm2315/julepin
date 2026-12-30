import {
  type MemberProps,
  DraftStatus,
  draftKey,
  useMemberDraft,
} from "./memberDraft";
import { money, parseMoney, type Member } from "./shared";

function suggestion(m: Member, dish: boolean) {
  const price = dish ? m.Wish?.Amount : m.Nomination?.Price;
  const item = dish ? m.Wish : m.Nomination;
  return {
    name: item?.Name || "",
    kind: item?.Kind || (dish ? "菜品" : ""),
    place: dish ? "" : m.Nomination?.Place || "",
    note: item?.Note || "",
    price: price ? String(price / 100) : "",
    qty: String(dish ? m.Wish?.Qty || 1 : 1),
  };
}
export default function Suggestions({ party, busy, send }: MemberProps) {
  const member = party.Members[party.Me],
    dish = party.Stage === "点菜";
  const op = dish ? "wish" : "nominate";
  const old = suggestion(member, dish);
  const version = member.Edits?.[op] || 0;
  const draft = useMemberDraft(draftKey(party, op), old, version);
  const { value: v, patch } = draft;
  const qty = Number(v.qty);
  const amount =
    dish && !v.price ? { cents: 0, error: "" } : parseMoney(v.price);
  const total = qty * amount.cents;
  const invalidQty = !/^\d+$/.test(v.qty) || qty < 1 || qty > 99;
  const priceError =
    v.price &&
    (amount.error || (total > 10000000 ? "预计小计不能超过 10 万元" : ""));
  const disabled = busy || draft.conflict || !!priceError || invalidQty;
  const latest = [
    old.name,
    old.price ? "¥" + old.price : "未填单价",
    dish ? old.qty + " 份" : "",
    old.place,
    old.kind,
    old.note,
  ]
    .filter(Boolean)
    .join(" · ");
  const difference = amount.cents - party.Budget;
  return (
    <section id="suggestion">
      <div className="member-heading">
        <h2>{dish ? "我的点菜心愿" : "我来提名餐厅"}</h2>
        <span>每人一条</span>
      </div>
      <p>
        {old.name
          ? "已提交 " + old.name + "，再次提交会更新建议。"
          : "提交后由发起人确认采用。"}
      </p>
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          if (disabled || (!dish && !v.price)) return;
          const item = {
            Name: v.name.trim(),
            Kind: v.kind.trim(),
            Note: v.note.trim(),
          };
          draft.submit(() =>
            send(op, {
              FormVersion: version,
              ...(dish
                ? { Order: [{ ...item, Qty: qty, Amount: amount.cents }] }
                : {
                    Shops: [
                      { ...item, Price: amount.cents, Place: v.place.trim() },
                    ],
                  }),
            }),
          );
        }}
      >
        <DraftStatus draft={draft} latest={latest} />
        <label>
          {dish ? "菜名" : "餐厅名称"}
          <input
            required
            maxLength={dish ? 40 : 32}
            placeholder={dish ? "例如，菌菇拼盘" : "填写门店全名"}
            value={v.name}
            onChange={(ev) => patch({ name: ev.target.value })}
          />
        </label>
        {!dish && (
          <label>
            地址
            <input
              value={v.place}
              maxLength={80}
              placeholder="街道及门牌号（选填）"
              onChange={(ev) => patch({ place: ev.target.value })}
            />
          </label>
        )}
        <div className="member-pair">
          {dish ? (
            <label>
              想点几份
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max="99"
                required
                value={v.qty}
                onChange={(ev) => patch({ qty: ev.target.value })}
              />
            </label>
          ) : null}
          <label>
            {dish ? "分类" : "菜系"}
            {dish ? (
              <select
                value={v.kind}
                onChange={(ev) => patch({ kind: ev.target.value })}
              >
                {["菜品", "主食", "酒水", "饮料", "其他"].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            ) : (
              <input
                value={v.kind}
                onChange={(ev) => patch({ kind: ev.target.value })}
                maxLength={30}
                placeholder="选填"
              />
            )}
          </label>
          <label className={dish ? "member-wide" : ""}>
            {dish ? "预计单价（元，选填）" : "人均（元）"}
            <input
              required={!dish}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              maxLength={14}
              value={v.price}
              aria-invalid={!!priceError}
              aria-describedby={priceError ? "estimate-error" : undefined}
              onChange={(ev) => patch({ price: ev.target.value })}
            />
          </label>
        </div>
        {priceError ? (
          <p id="estimate-error" role="alert" className="field-error">
            {priceError}
          </p>
        ) : (
          !!amount.cents &&
          !invalidQty && (
            <p
              className={"estimate" + (!dish && difference > 0 ? " warn" : "")}
              role="status"
            >
              {dish
                ? "预计小计 " + money(total)
                : "预计全桌 " +
                  money(amount.cents * party.Members.length) +
                  " · " +
                  (difference > 0
                    ? "人均超出预算 " + money(difference)
                    : difference < 0
                      ? "人均低于预算 " + money(-difference)
                      : "正好符合预算")}
            </p>
          )
        )}
        <label>
          {dish ? "做法与备注" : "推荐理由"}
          <textarea
            rows={2}
            value={v.note}
            maxLength={150}
            onChange={(ev) => patch({ note: ev.target.value })}
            placeholder={
              dish ? "口味、分量等（选填）" : "例如，有包间，离学校近（选填）"
            }
          />
        </label>
        <button disabled={disabled} className="primary full">
          {dish ? "提交点菜心愿" : "提交餐厅提名"}
        </button>
      </form>
    </section>
  );
}
