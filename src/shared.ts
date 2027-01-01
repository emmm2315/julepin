export type Profile = {
  Name: string;
  Drink: boolean;
  Heat: string;
  Leave: string;
  Note: string;
  Avoid: string[];
};
export type Member = Profile & {
  Edits?: Partial<
    Record<"preferences" | "nominate" | "wish" | "review", number>
  >;
  Nomination: Shop | null;
  Wish: Line | null;
  Skipped: boolean;
  Vote: number;
  Issue: string;
  Reply: string;
  Paid: number;
  Confirmed: boolean;
  NeedsReview: boolean;
  Reported: number;
  Method: string;
  Stars: number;
  Review: string;
};
export type Shop = {
  Name: string;
  Place: string;
  Kind: string;
  Photo: string;
  Price: number;
  Note: string;
};
export type Line = {
  Source?: number;
  // Local links between an editable order line and a member's suggestion.
  wishFrom?: number;
  wishSnapshot?: string;
  Name: string;
  Kind: string;
  At: string;
  Note: string;
  Qty: number;
  Amount: number;
  Units: boolean;
  Weights: number[];
  DrinkExceptions?: number[] | null;
};
export type Draft = {
  Sample?: boolean;
  Minimum: number;
  Lucky?: number;
  Stamp?: string;
  Coupon?: string;
  SeatFee: number;
  RoundTo: number;
  ExtraTo: number;
  Lines: Line[];
  Total: number;
  Discount: number;
  Fee: number;
  Equal: boolean;
  Note: string;
};
// Invalid text is kept in the local editor, never in the numeric server draft.
export type FeeInputErrors = Partial<
  Record<"Minimum" | "Discount" | "Fee" | "SeatFee", string>
>;
export type Bill = Draft & {
  Saving: number;
  Tail: number;
  Adjust?: number[];
  Rounding: number;
  Shares: number[][];
  Due: number[];
  Rebate: number[];
  Service: number[];
};
type EventInfo = {
  ID: number;
  Title: string;
  Start: string;
  Zone: string;
  Stage: string;
  Budget: number;
  Example: boolean;
};
export type Summary = EventInfo & {
  Seat: number;
  People: number;
  Voted: boolean;
  Skipped: boolean;
  Venue: string;
  Photo: string;
};
export type Party = EventInfo & {
  Code: string;
  Me: number;
  Revision: number;
  Members: Member[];
  Round: number;
  Shops: Shop[];
  Winner: number;
  Order: Line[];
  Draft: Draft;
  Bills: Bill[] | null;
  Booking: string;
  Log: string[];
  Ledger:
    | {
        Member: number;
        Version: number;
        Previous: number;
        Amount: number;
        Balance: number;
        Action: string;
        Reason: string;
        At: string;
      }[]
    | null;
  Note: string;
};
export const id = Number(location.pathname.split("/")[2]),
  money = (c: number) => "¥" + (c / 100).toFixed(2),
  sum = (a: number[]) => a.reduce((s, v) => s + Number(v || 0), 0);
export const bans = ["不吃香菜", "海鲜过敏", "不吃内脏", "不吃花生"],
  heat = ["不辣", "微辣", "中辣", "重辣"];
export const blank = (): Profile => ({
  Name: "",
  Drink: false,
  Heat: "微辣",
  Leave: "",
  Note: "",
  Avoid: [],
});
export const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o));
export function parseMoney(raw: string, zero = false, maxYuan = 100000) {
  if (!/^\d+(\.\d{1,2})?$/.test(raw))
    return { error: "请输入金额，最多两位小数", cents: 0 };
  const [whole, fraction = ""] = raw.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (cents > maxYuan * 100)
    return { error: "金额不能超过 " + maxYuan / 10000 + " 万元", cents: 0 };
  if (!zero && cents === 0) return { error: "金额必须大于零", cents: 0 };
  return { cents, error: "" };
}
export class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
export function explain(err: unknown) {
  return err instanceof Error ? err.message : "操作失败，请重试";
}
export async function api<T = Party>(
  path = "",
  data?: object,
  signal?: AbortSignal,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(
      "/api/v1/events" + path,
      data
        ? {
            method: "POST",
            signal,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
          }
        : { signal },
    );
  } catch {
    throw new RequestError(
      "暂时连不上聚乐拼。请保留此页，检查本机服务是否已启动后再试。",
      0,
    );
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || body === null)
    throw new RequestError(
      body?.error || "服务没有返回有效数据，请重试。",
      res.status,
    );
  return body;
}
export const photo = (s: Pick<Shop, "Photo">) =>
  "/" +
  (["beef", "pot", "grill"].includes(s.Photo) ? s.Photo : "feast") +
  ".jpg";
export const demo: Shop[] = [
  [
    "山城老巷火锅",
    "大学城南门 · 银杏路 28 号",
    "川渝火锅",
    "pot",
    9800,
    "鸳鸯双锅，蘸料自取",
  ],
  [
    "潮汕鲜切牛肉锅",
    "学府路 68 号",
    "潮汕牛肉",
    "beef",
    8800,
    "清汤鲜切，可去香菜",
  ],
  [
    "深夜炭火小馆",
    "星光街 19 号",
    "炭火烧烤",
    "grill",
    10800,
    "可免辣，提供鲜榨果汁",
  ],
].map(
  ([Name, Place, Kind, Photo, Price, Note]) =>
    ({ Name, Place, Kind, Photo, Price, Note }) as Shop,
);
export function excluded(l: Line, m: Member, index = -1) {
  return l.Kind === "酒水" && !m.Drink && !l.DrinkExceptions?.includes(index)
    ? "不喝酒"
    : m.Leave && l.At > m.Leave
      ? "已离场"
      : "";
}
