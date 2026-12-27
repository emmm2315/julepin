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

async function workspace(p) {
  const id = await sample(p);
  await click(p, "按原票修正酒水为 ¥76");
  await click(p, "确认小票并分账");
  await p.locator(".people").waitFor();
  return id;
}
const editShare = async (p, row, who) => {
  await p.locator(".desk .dish").nth(row).click();
  await p.locator(".player .who").nth(who).click();
};
async function save(p, expected = 200) {
  const reply = p.waitForResponse((r) => r.url().endsWith("/draft"));
  await click(p, "保存草稿");
  assert.equal((await reply).status(), expected);
  if (expected === 200) await p.getByText("已保存", { exact: true }).waitFor();
}
test("HE02: merge disjoint changes, require a decision for overlapping edits", async (t) => {
  const a = await page(t),
    id = await workspace(a),
    b = await a.context().newPage();
  await b.goto(a.url());
  await b.locator(".people").waitFor();
  await editShare(a, 0, 4);
  await save(a);
  await editShare(b, 1, 2);
  await save(b, 409);
  await click(b, "重新同步");
  await b.locator("dialog .diff-item").nth(1).waitFor();
  await shot(b, "merge");
  await b.reload();
  await click(b, "合并到本页");
  await save(b);
  const lines = (await read(a, id)).Draft.Lines;
  assert.deepEqual(lines[0].Weights, [1, 1, 1, 1, 0]);
  assert.deepEqual(lines[1].Weights, [1, 1, 0, 1, 1]);
  await a.reload();
  await editShare(a, 0, 2);
  await save(a);
  await editShare(b, 0, 1);
  await save(b, 409);
  await click(b, "重新同步");
  await b.getByText("双方都修改过").waitFor();
  assert(await b.getByRole("button", { name: "合并到本页" }).isDisabled());
  await b.locator("dialog input[value=remote]").check();
  await click(b, "合并到本页");
  await save(b);
  assert.deepEqual((await read(b, id)).Draft.Lines[0].Weights, [1, 1, 0, 1, 0]);
});
test("HE10: disconnected draft remains editable and can retry", async (t) => {
  const h = await page(t),
    id = await workspace(h);
  await editShare(h, 0, 4);
  await h.context().setOffline(true);
  await click(h, "保存草稿");
  await h.getByText(/本次草稿尚未确认保存/).waitFor();
  assert.doesNotMatch(
    await h.locator(".alert").innerText(),
    /Failed to fetch|TypeError/,
  );
  await h.context().setOffline(false);
  const response = h.waitForResponse((r) => r.url().endsWith("/draft"));
  await click(h, "重试保存");
  assert.equal((await response).status(), 200);
  assert.deepEqual((await read(h, id)).Draft.Lines[0].Weights, [1, 1, 1, 1, 0]);
});
