export type Profile = {
  Name: string;
  Drink: boolean;
  Heat: string;
  Leave: string;
  Note: string;
  Avoid: string[];
};
export type Member = Profile & {
  Nomination: Shop | null;
  Wish: Line | null;
  Vote: number;
  Issue: string;
  Reply: string;
  Paid: number;
  Confirmed: boolean;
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
export type Summary = {
  ID: number;
  Title: string;
  Start: string;
  Zone: string;
  Stage: string;
  Budget: number;
  Seat: number;
};
export type Party = Summary & {
  Example: boolean;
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
export async function api<T = Party>(path = "", data?: object): Promise<T> {
  const res = await fetch(
    "/api/v1/events" + path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
  const body = await res.json();
  if (!res.ok) throw Error(body.error || "请求失败");
  return body;
}
export const photo = (s: Shop) =>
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
