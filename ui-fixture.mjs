import { before, after } from "node:test";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
const base = "http://127.0.0.1:" + (process.env.JULEPIN_TEST_PORT || "18681"),
  api = base + "/api/v1/events";
let browser;
before(async () => {
  fs.mkdirSync("test-results/repairs", { recursive: true });
  browser = await chromium.launch({ channel: "msedge" });
});
after(async () => {
  await browser?.close();
});
async function page(t, width = 1366) {
  const ctx = await browser.newContext({
    viewport: { width, height: width < 768 ? 844 : 768 },
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  ctx.setDefaultTimeout(8500);
  t.after(async () => {
    await ctx.close();
    assert.deepEqual(errors, []);
  });
  return p;
}
const click = (p, name) =>
  p.getByRole("button", { name, exact: true }).first().click();
const shot = (p, name) =>
  p.screenshot({
    path: "test-results/repairs/" + name + ".png",
    animations: "disabled",
  });
const profile = (Name) => ({ Name, Drink: false, Heat: "微辣", Avoid: [] });
async function post(p, path, data) {
  const response = await p.request.post(api + path, { data });
  const value = await response.json();
  assert.equal(response.status(), 200, value.error || path);
  return value;
}
const read = async (p, id) => (await p.request.get(api + "/" + id)).json();
const start = "2026-12-27T18:30";
async function party(t) {
  const h = await page(t),
    m = await page(t, 390);
  const { ID: id, Code } = await post(h, "", {
    Title: "周末聚餐",
    Budget: 12000,
    Start: start,
    Zone: "大学城",
    Profile: profile("林一"),
  });
  await post(m, "/join", { Code, Profile: profile("阿杰") });
  const url = base + "/host/" + id;
  const send = async (p, action, data = {}) => {
    const e = await read(h, id);
    return post(p, "/" + id + "/" + action, {
      Revision: e.Revision,
      Version: e.Bills?.length || 0,
      Round: e.Round,
      ...data,
    });
  };
  async function order() {
    await send(h, "start", {
      Shops: [
        { Name: "松林小馆", Price: 8800 },
        { Name: "老街火锅", Price: 9800 },
      ],
    });
    for (const p of [h, m]) await send(p, "vote", { Value: 1 });
    await send(h, "lock");
  }
  return { h, m, id, url, Code, send, order };
}
const dish = (Amount = 2800) => ({
  Name: "菌菇拼盘",
  Kind: "菜品",
  Qty: 1,
  Amount,
  At: start,
  Note: "",
});

export { base, page, click, shot, post, read, start, party, dish, profile };
