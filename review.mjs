import { test, before, after } from "node:test";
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
  return { h, m, id, url, send, order };
}
const dish = (Amount = 2800) => ({
  Name: "菌菇拼盘",
  Kind: "菜品",
  Qty: 1,
  Amount,
  At: start,
  Note: "",
});
async function sample(p) {
  await p.goto(base + "/host");
  await click(p, "载入五人示例");
  await p.locator(".ticketlist button").nth(5).waitFor();
  return +p.url().split("/").at(-1);
}
test("HE01: two offsetting prices require separate review before splitting", async (t) => {
  const p = await page(t);
  const id = await sample(p);
  await p.locator(".ticketlist button").first().click();
  await click(p, "修改金额");
  await p.locator("dialog .dial input").fill("66");
  await click(p, "完成");
  await p.getByText(/仍有 2 项待核对/).waitFor();
  assert.equal(await p.getByText("已核对一致", { exact: true }).count(), 0);
  await click(p, "核对差异（2）");
  const boxes = p.locator("dialog input[type=checkbox]");
  assert.equal(await boxes.count(), 2);
  await boxes.first().check();
  assert(await p.getByRole("button", { name: "确认差异并分账" }).isDisabled());
  await shot(p, "receipt");
  await click(p, "返回修正");
  await click(p, "核对差异（2）");
  assert.equal(await boxes.first().isChecked(), false);
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  await click(p, "确认差异并分账");
  await p.locator(".people").waitFor();
  assert.match((await read(p, id)).Log.at(-1), /第 4 行/);
});
test("HE08: repeated dishes retain identity after edit, removal and undo", async (t) => {
  const { h, send, order, url } = await party(t);
  await order();
  await send(h, "order", {
    Order: [dish(), dish(4200)],
    Reservation: { Guests: 2, Arrival: start },
  });
  await h.goto(url);
  const second = h.locator("button.ticketrow").nth(1);
  await second.click();
  assert.equal(await h.locator(".ticketrow.lit").count(), 1);
  assert.match(await h.locator(".focusline .band").innerText(), /42.00/);
  await click(h, "修改金额");
  await h.locator("dialog").getByLabel("菜名").fill("菌菇拼盘加量");
  await click(h, "完成");
  await h.locator("button.ticketrow").first().click();
  await second.click();
  assert.match(await h.locator(".focusline").innerText(), /加量/);
  await click(h, "修改金额");
  await click(h, "删除");
  await click(h, "撤销");
  await second.click();
  assert.match(await h.locator(".focusline").innerText(), /加量/);
  assert.equal(await h.locator(".ticketrow.lit").count(), 1);
  await shot(h, "duplicate");
});
