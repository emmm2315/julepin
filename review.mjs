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

async function settlement(t) {
  const s = await party(t);
  const { h, send, order, url } = s;
  await order();
  await send(h, "order", {
    Order: [dish()],
    Reservation: { Arrival: start, Guests: 2 },
  });
  const { Order } = await read(h, s.id);
  const Draft = { Lines: [{ ...Order[0], Weights: [1, 1] }], Total: 2800 };
  await send(h, "receipt", { Draft });
  await send(h, "publish", { Draft });
  await h.goto(url);
  await h.locator(".badge").first().waitFor();
  return s;
}
const waitModalClose = (p) =>
  p.locator("dialog[open]").waitFor({ state: "hidden" });
test("HE04: correct a settled payment without rewriting the original entry", async (t) => {
  const { h, m, id } = await settlement(t);
  const badge = h.locator(".badge").nth(1);
  await badge.click();
  await click(h, "确认到账");
  await waitModalClose(h);
  await badge.click();
  await click(h, "更正收款");
  await h.getByLabel("更正后累计实收").fill("8");
  const submit = h.getByRole("button", { name: "确认更正" });
  assert(await submit.isDisabled());
  await h.getByLabel("更正原因").fill("实收八元，误登记为全额");
  await shot(h, "adjust");
  await submit.click();
  await waitModalClose(h);
  await h.reload();
  await badge.waitFor();
  const v = await read(h, id);
  assert.equal(v.Members[1].Paid, 800);
  assert.deepEqual(
    v.Ledger.map((x) => x.Amount),
    [1400, -600],
  );
  assert.equal((await read(m, id)).Ledger, null);
  await h.locator(".ledger").nth(1).getByText("凭证", { exact: true }).click();
  await h.locator("dialog summary").click();
  await h.getByText("实收八元，误登记为全额").waitFor();
  await shot(h, "ledger");
  await h.keyboard.press("Escape");
  await badge.click();
  assert.equal(await h.getByLabel("本次收款金额").inputValue(), "6");
});
test("HE05: unrelated updates keep input; balance changes require acknowledgement", async (t) => {
  const { h, m, send, id } = await settlement(t);
  const badges = h.locator(".badge");
  await badges.first().click();
  const field = h.getByLabel("本次收款金额"),
    memo = h.getByLabel("登记备注");
  await field.fill("8");
  await memo.fill("实收八元");
  await send(m, "transfer", { Text: "现金" });
  await badges.nth(1).filter({ hasText: "已报转账" }).waitFor();
  assert.equal(await field.inputValue(), "8");
  assert.equal(await memo.inputValue(), "实收八元");
  await send(h, "paid", { Index: 0, Text: "现金", Payment: 100 });
  await h.getByText("这笔记录已更新，原输入已保留").waitFor();
  assert(await h.getByRole("button", { name: "确认到账" }).isDisabled());
  assert.equal(await field.inputValue(), "8");
  await shot(h, "live");
  await click(h, "已核对最新记录");
  await click(h, "确认到账");
  await waitModalClose(h);
  assert.equal((await read(h, id)).Members[0].Paid, 900);
});

test("HE03: missing voters can return or skip without losing their seats", async (t) => {
  const { h, m, id, url, send } = await party(t);
  await send(h, "start", {
    Shops: [
      { Name: "甲店", Price: 8800 },
      { Name: "乙店", Price: 6800 },
    ],
  });
  await send(h, "vote", { Value: 1 });
  await h.goto(url);
  await click(h, "跳过本轮");
  await click(h, "取消");
  assert(await h.getByRole("button", { name: "等待全员投票" }).isDisabled());
  await click(h, "跳过本轮");
  await click(h, "确认跳过");
  await h.getByRole("button", { name: "锁定餐厅" }).waitFor();
  await m.goto(base + "/m/" + id);
  await m.getByText(/你已暂时跳过本轮/).waitFor();
  await click(m, "投给这家");
  await m.getByText("已选这家").waitFor();
  await h.reload();
  await click(h, "退回邀请");
  await click(h, "清票并退回邀请");
  await h.getByText("候选餐厅", { exact: true }).waitFor();
  assert.equal(await h.getByLabel("店名").first().inputValue(), "甲店");
  await click(h, "开始投票");
  await h.getByText(/第 2 轮/).waitFor();
  await send(h, "vote", { Value: 2 });
  await h.reload();
  await click(h, "跳过本轮");
  await click(h, "确认跳过");
  await h.getByText("恢复投票", { exact: true }).waitFor();
  await shot(h, "abstain");
  await click(h, "恢复投票");
  await h.getByRole("button", { name: "等待全员投票" }).waitFor();
  await click(h, "跳过本轮");
  await click(h, "确认跳过");
  await click(h, "锁定餐厅");
  await h.getByText("共享点菜", { exact: true }).waitFor();
  const v = await read(h, id);
  assert.equal(v.Winner, 1);
  assert.equal(v.Members.length, 2);
  assert.equal(v.Members[1].Vote, 0);
});

test("HE06: examples append, deduplicate and undo without destroying manual candidates", async (t) => {
  const { h, url } = await party(t);
  await h.goto(url);
  const names = h.getByLabel("店名");
  await names.first().fill("松林小馆");
  await h.getByLabel("人均（元）").first().fill("76");
  await h.getByLabel("推荐理由").first().fill("有包间");
  await click(h, "追加示例餐厅");
  assert.equal(await names.count(), 4);
  await names.nth(1).fill("改名的示例");
  await click(h, "撤销示例");
  assert.equal(await names.count(), 2);
  assert.equal(await names.nth(1).inputValue(), "改名的示例");
  await names.nth(1).fill("山城老巷火锅");
  await click(h, "追加示例餐厅");
  await h.reload();
  await names.nth(3).waitFor();
  assert.equal(await names.count(), 4);
  assert.equal(await names.first().inputValue(), "松林小馆");
  assert.equal(await h.getByLabel("人均（元）").first().inputValue(), "76");
  assert.equal(await h.getByLabel("推荐理由").first().inputValue(), "有包间");
});
test("HE07: adopting a wish once, deliberate quantity changes and deletion are distinct", async (t) => {
  const { h, m, order, url, send } = await party(t);
  await order();
  await send(m, "wish", { Order: [dish()] });
  await h.goto(url);
  await h.getByRole("button", { name: "加入订单" }).dblclick();
  assert.equal(await h.getByLabel("菜名").count(), 1);
  await h.getByText("已加入 1 份").waitFor();
  await click(h, "再加一份");
  assert.match(await h.locator("aside .entry").first().innerText(), /56.00/);
  await h.reload();
  await h.getByText("已加入 2 份").waitFor();
  await click(h, "删除");
  await h.getByText("加入订单").waitFor();
  await click(h, "撤销删除");
  await h.getByText("已加入 2 份").waitFor();
  assert.equal(await h.getByLabel("菜名").count(), 1);
  await shot(h, "wish");
});

test("HE09/16: reveal hidden invalid fees, distinguish savings from net difference", async (t) => {
  const p = await page(t);
  await workspace(p);
  await click(p, "下一步：分摊优惠");
  await p.getByText("更换优惠", { exact: true }).click();
  await p.locator("dialog").getByText("团购立减券", { exact: true }).click();
  await p.getByText("调单价", { exact: true }).click();
  await click(p, "应用餐位费 ¥7.50");
  await p.getByText("结账抹零", { exact: true }).click();
  await p.locator(".cards").waitFor();
  const panel = await p.locator(".dark").innerText();
  assert.match(panel, /355.00/);
  assert.match(panel, /30.50/);
  assert.match(panel, /较菜价少付 ¥23.00/);
  const title = p.locator(".options summary");
  await title.click();
  const value = p.getByLabel("优惠（元）").first();
  await value.fill("20.990");
  await title.click();
  assert.match(await title.innerText(), /1 处待修正/);
  await shot(p, "hidden");
  await click(p, "确认并生成结算账单");
  await p.locator(".options[open] input:focus").waitFor();
  assert(await value.evaluate((el) => el === document.activeElement));
  assert.equal(await p.locator("dialog").count(), 0);
  await value.fill("20.99");
  await p.locator(".cards").waitFor();
  assert.doesNotMatch(await title.innerText(), /待修正/);
  await click(p, "确认并生成结算账单");
  await p.getByRole("button", { name: "发布账单" }).waitFor();
});

test("HE12: keyboard users can identify the source and target of a transfer and undo it", async (t) => {
  const p = await page(t);
  await workspace(p);
  await p.locator(".desk button.dish").filter({ hasText: "精酿啤酒" }).click();
  const plus = p.getByRole("button", { name: /精酿啤酒.*从阿杰转 1 瓶给小明/ });
  await plus.focus();
  await p
    .locator(".tray [role=status]")
    .filter({ hasText: "从阿杰转" })
    .waitFor();
  await plus.press("Space");
  await p
    .locator(".tray [role=status]")
    .filter({ hasText: /小明现有 3 瓶/ })
    .waitFor();
  await p.locator(".toast").waitFor({ state: "hidden" });
  await shot(p, "step");
  await p.keyboard.press("Control+z");
  assert.equal(
    await p
      .locator(".player strong.orange")
      .filter({ hasText: "38.00" })
      .count(),
    2,
  );
});
test("HE11: financial controls and per-person details fit small viewports", async (t) => {
  const p = await page(t);
  await workspace(p);
  await click(p, "下一步：分摊优惠");
  await p.locator(".cards article").nth(4).waitFor();
  assert.equal(await p.locator(".tray").isVisible(), false);
  await p.locator(".toast").waitFor({ state: "hidden" });
  for (const width of [1366, 1280, 1024, 768, 390, 360]) {
    const height = width > 768 ? 768 : 844;
    await p.setViewportSize({ width, height });
    const dims = await p.locator(".fees-page").evaluate((root) => {
      const visible = Array.from(root.querySelectorAll("*")).filter(
        (e) => e.getClientRects().length > 0,
      );
      return {
        width: document.documentElement.scrollWidth,
        height: document.documentElement.scrollHeight,
        cta: Math.ceil(
          root.querySelector(".dock .primary").getBoundingClientRect().bottom,
        ),
        buttons: visible.filter((e) => e.tagName === "BUTTON").length,
        sizes: [
          ...new Set(
            visible
              .filter((n) =>
                Array.from(n.childNodes).some(
                  (c) => c.nodeType === 3 && c.textContent.trim(),
                ),
              )
              .map((n) => getComputedStyle(n).fontSize),
          ),
        ],
      };
    });
    console.log("费用页", width, dims);
    assert.equal(dims.width, width);
    assert(dims.cta <= height, "primary action should be above fold");
    if (width === 390 || width === 1366) await shot(p, "fees-" + width);
  }
  const first = p.locator(".cards article").first();
  await first.locator("summary").click();
  assert(await first.getByText(/餐品小计/).isVisible());
});

test("Upgrade: old tab drafts keep receipt edits and allocations", async (t) => {
  const h = await page(t),
    id = await sample(h);
  const legacy = async (stage) =>
    h.evaluate(
      ({ key }) => {
        const entry = JSON.parse(sessionStorage.getItem(key));
        delete entry.base;
        delete entry.d.Sample;
        for (const row of entry.d.Lines) delete row.Source;
        sessionStorage.setItem(key, JSON.stringify(entry));
      },
      { key: "jlp:" + id + ":" + stage },
    );
  await click(h, "按原票修正酒水为 ¥76");
  await legacy("核票");
  await h.reload();
  await click(h, "确认小票并分账");
  await editShare(h, 0, 4);
  await legacy("分账");
  await h.reload();
  await save(h);
  const { Draft } = await read(h, id);
  assert.deepEqual(Draft.Lines[0].Weights, [1, 1, 1, 1, 0]);
  assert.deepEqual(
    Draft.Lines.map((l) => l.Source),
    [1, 2, 3, 4, 5, 6],
  );
});
