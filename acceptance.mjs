import { checkAmounts, reviewBill } from "./test-browser.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  base,
  page,
  party,
  click,
  post,
  read,
  shot,
  start,
  profile,
  dish,
} from "./ui-fixture.mjs";

const endpoint = base + "/api/v1/events";
const button = (p, name) =>
  p.getByRole("button", { name, exact: true }).first();
async function save(p, label, op) {
  const response = p.waitForResponse(
    (r) => r.request().method() === "POST" && r.url().endsWith("/" + op),
  );
  await click(p, label);
  const r = await response;
  const value = await r.json();
  assert.equal(r.status(), 200, value.error);
  return value;
}

test("A01 自动同步新预算，独立的集合说明保留，同项冲突必须选择", async (t) => {
  const { h, id, url } = await party(t);
  const second = await h.context().newPage();
  await Promise.all([h.goto(url), second.goto(url)]);
  for (const p of [h, second]) await click(p, "编辑资料");
  await second.getByLabel("聚会说明").fill("南门集合");
  await h.getByLabel("人均预算（元）").fill("150");
  await save(h, "保存资料", "info");
  await second.getByText(/已同步另一窗口的人均预算/).waitFor();
  assert.equal(await second.getByLabel("人均预算（元）").inputValue(), "150");
  await second
    .locator("aside form")
    .screenshot({ path: "test-results/repairs/a01-sync.png" });
  const updated = await save(second, "保存资料", "info");
  assert.equal(updated.Budget, 15000);
  assert.equal(updated.Note, "南门集合");
  await Promise.all([h.reload(), second.reload()]);
  for (const p of [h, second]) await click(p, "编辑资料");
  await second.getByLabel("人均预算（元）").fill("160");
  await h.getByLabel("人均预算（元）").fill("175");
  await save(h, "保存资料", "info");
  await second.getByText(/同一项有两份修改/).waitFor();
  assert(await button(second, "保存资料").isDisabled());
  assert.equal((await read(h, id)).Budget, 17500);
  await second
    .locator(".info-conflict")
    .screenshot({ path: "test-results/repairs/a01-info-conflict.png" });
  await click(second, "保留本页值");
  const result = await save(second, "保存资料", "info");
  assert.equal(result.Budget, 16000);
  assert.equal(result.Note, "南门集合");
});

test("A01 后端在轮询前原子合并，拒绝同一字段的旧提交", async (t) => {
  const { h, id } = await party(t);
  const { Title, Zone, Start, Note, Budget, Revision, Round } = await read(
    h,
    id,
  );
  const InfoBase = { Title, Zone, Start, Note, Budget };
  const update = (payload) =>
    h.request.post(endpoint + "/" + id + "/info", {
      data: { ...InfoBase, InfoBase, Revision, Round, ...payload },
    });
  const pair = await Promise.all([
    update({ Zone: "南门" }),
    update({ Budget: 15000 }),
  ]);
  assert.deepEqual(
    pair.map((r) => r.status()),
    [200, 200],
  );
  const stale = await update({ Budget: 17000, Note: "不应写入" });
  assert.equal(stale.status(), 409);
  const e = await read(h, id);
  assert.deepEqual([e.Zone, e.Budget, e.Note], ["南门", 15000, Note]);
});

async function sampleFees(p) {
  await p.goto(base + "/host");
  await click(p, "载入五人示例");
  await click(p, "按原票修正酒水为 ¥76");
  await click(p, "确认小票并分账");
  await click(p, "下一步：分摊优惠");
  await p.locator(".cards").first().waitFor();
  return +p.url().split("/").at(-1);
}

for (const kind of ["一次填入", "逐键输入"])
  test("A02 " + kind + "后跨步及刷新仍阻止无效优惠发布", async (t) => {
    const p = await page(t);
    const id = await sampleFees(p);
    await click(p, "高级费用");
    const discount = p.getByLabel("优惠（元）").first();
    if (kind === "一次填入") await discount.fill("20.999");
    else {
      await discount.fill("");
      await discount.pressSequentially("20.999", { delay: 25 });
    }
    assert(await p.getByRole("button", { name: "应用并试算" }).isDisabled());
    await p.keyboard.press("Escape");
    assert(
      await p.getByRole("button", { name: "确认并生成结算账单" }).isDisabled(),
    );
    assert.equal(await p.locator("dialog[open]").count(), 0);
    await click(p, "返回调整分账");
    await p.getByText(/费用中有未修正的金额/).waitFor();
    await click(p, "下一步：分摊优惠");
    await click(p, "定位错误");
    assert.equal(await discount.inputValue(), "20.999");
    await p.reload();
    await click(p, "返回修正费用");
    assert(
      await p.getByRole("button", { name: "确认并生成结算账单" }).isDisabled(),
    );
    assert.equal(await p.locator("dialog[open]").count(), 0);
    await click(p, "定位错误");
    await p.locator("dialog input:focus").waitFor();
    assert.equal(await discount.inputValue(), "20.999");
    assert.equal((await read(p, id)).Bills, null);
    await shot(p, kind === "一次填入" ? "a02-paste" : "a02-typing");
    if (kind === "一次填入")
      await p
        .locator("dialog .field-error")
        .first()
        .screenshot({ path: "test-results/repairs/a02-restore.png" });
    await discount.fill("20.99");
    await click(p, "应用并试算");
    await reviewBill(p);
    await p.locator("dialog[open]").screenshot({
      path:
        "test-results/repairs/a02-final-" +
        (kind === "一次填入" ? "paste" : "typing") +
        ".png",
    });
    const value = await save(p, "发布账单", "publish");
    assert.equal(value.Bills[0].Discount, 2099);
    assert.equal(
      value.Bills[0].Due.reduce((a, b) => a + b, 0),
      35701,
    );
  });

test("A02 多个错误各自恢复，不能在分账页绕过校验保存", async (t) => {
  const p = await page(t, 390);
  const id = await sampleFees(p);
  const before = await read(p, id);
  await click(p, "高级费用");
  await p.getByLabel("优惠（元）").first().fill("40.000");
  await p.getByLabel("附加费（元，均摊）").fill("");
  await p.keyboard.press("Escape");
  await click(p, "返回调整分账");
  await click(p, "保存草稿");
  await p.getByText(/2 处待修正/).waitFor();
  assert.equal((await read(p, id)).Revision, before.Revision);
  await click(p, "恢复优惠为 ¥40.00");
  await p.getByText(/1 处待修正/).waitFor();
  await click(p, "定位错误");
  assert.equal(await p.getByLabel("附加费（元，均摊）").inputValue(), "");
  await p.keyboard.press("Escape");
  await click(p, "恢复附加费为 ¥0.00");
  const v = await save(p, "保存草稿", "draft");
  assert.equal(v.Draft.Discount, 4000);
  assert.equal(v.Draft.Fee, 0);
});

test("A03 已收齐后同额换菜，个人可复核且归档受服务端保护", async (t) => {
  const { m, h, id, url, order, send } = await party(t);
  await order();
  const placed = await send(h, "order", {
    Order: [
      { ...dish(2000), Name: "牛肉" },
      { ...dish(2000), Name: "虾饺" },
    ],
    Reservation: { Guests: 2, Arrival: start },
  });
  const Draft = {
    Lines: placed.Order.map((l, i) => ({ ...l, Weights: i ? [0, 1] : [1, 0] })),
    Total: 4000,
  };
  await send(h, "receipt", { Draft });
  await send(h, "publish", { Draft });
  await m.goto(base + "/m/" + id);
  await save(m, "确认账单", "confirm");
  const paid = await send(h, "collect", { Value: 4000 });
  await h.goto(url);
  await click(h, "修改分摊");
  for (const k of [0, 1]) {
    await h.locator(".desk .dish").nth(k).click();
    await h
      .locator(".player .who")
      .nth(1 - k)
      .click();
    await h.locator(".player .who").nth(k).click();
  }
  await click(h, "下一步：分摊优惠");
  await h.getByLabel("改账原因").fill("对调两人的消费明细");
  await reviewBill(h);
  const latest = await save(h, "发布账单", "publish");
  assert.deepEqual(latest.Bills[1].Due, [2000, 2000]);
  assert.deepEqual(latest.Ledger, paid.Ledger);
  assert.equal(latest.Members[1].NeedsReview, true);
  assert.equal(latest.Members[1].Confirmed, false);
  await h.locator("#pending-reviews").getByText(/阿杰/).waitFor();
  assert(await button(h, "结清并归档").isDisabled());
  const denied = await h.request.post(endpoint + "/" + id + "/archive", {
    data: { Revision: latest.Revision },
  });
  assert.equal(denied.status(), 422);
  assert.match((await denied.json()).error, /尚未复核/);
  await m.reload();
  await m.getByText(/第 2 版明细待复核/).waitFor();
  await m.getByText("查看历次明细").click();
  await m
    .locator(".personal-bill")
    .screenshot({ path: "test-results/repairs/a03-member.png" });
  await shot(h, "a03-host");
  const stale = await m.request.post(endpoint + "/" + id + "/confirm", {
    data: { Version: 1 },
  });
  assert.equal(stale.status(), 409);
  await save(m, "确认账单", "confirm");
  await h.locator("#pending-reviews").waitFor({ state: "hidden" });
  await click(h, "结清并归档");
  const archived = await save(h, "确认归档", "archive");
  assert.equal(archived.Stage, "归档");
  assert.equal(archived.Members[1].NeedsReview, false);
  assert.equal(archived.Members[1].Confirmed, true);
  assert.deepEqual(archived.Ledger, paid.Ledger);
});

test("A04 三人均分三十道菜，两端按分轮换且手动优先人可切回", async (t) => {
  const { h, m, Code, url, id, send } = await party(t);
  const third = await page(t, 390);
  await post(third, "/join", { Code, Profile: profile("小何") });
  await send(h, "start", {
    Shops: [
      { Name: "甲店", Price: 5000 },
      { Name: "乙店", Price: 8000 },
    ],
  });
  for (const p of [h, m, third]) await send(p, "vote", { Value: 1 });
  await send(h, "lock");
  const placed = await send(h, "order", {
    Order: Array.from({ length: 30 }, (_, i) => ({
      ...dish(1000),
      Name: "小菜 " + (i + 1),
    })),
    Reservation: { Guests: 3, Arrival: start },
  });
  const Draft = {
    Lines: placed.Order.map((l) => ({ ...l, Weights: [1, 1, 1] })),
    Total: 30000,
  };
  await send(h, "receipt", { Draft });
  await h.goto(url);
  await h.locator(".player").nth(2).waitFor();
  const expected = [10000, 10000, 10000];
  const preview = await send(h, "preview", { Draft });
  assert.deepEqual(preview.Due, expected);
  const format = (c) => "¥" + (c / 100).toFixed(2);
  const gross = async () => h.locator(".player .who p").allTextContents();
  assert.deepEqual(
    await gross(),
    expected.map((c) => "全桌累计 " + format(c)),
  );
  for (const k of [0, 1, 2, 4, 28, 29]) {
    await h.locator(".desk button.dish").nth(k).click();
    await checkAmounts(
      h,
      ".player strong.orange",
      preview.Shares[k].map(format),
    );
  }
  await click(h, "下一步：分摊优惠");
  const totals = h.locator(".cards article h2");
  await totals.nth(2).waitFor();
  assert.deepEqual(await totals.allTextContents(), expected.map(format));
  await click(h, "高级费用");
  const extra = h.getByLabel("尾差优先顺序");
  await extra.selectOption("2");
  await click(h, "应用并试算");
  await checkAmounts(h, ".cards article h2", [9990, 10020, 9990].map(format));
  assert.deepEqual(
    await totals.allTextContents(),
    [9990, 10020, 9990].map(format),
  );
  await click(h, "返回调整分账");
  await checkAmounts(
    h,
    ".player .who p",
    [9990, 10020, 9990].map((c) => "全桌累计 " + format(c)),
  );
  assert.deepEqual(
    await gross(),
    [9990, 10020, 9990].map((c) => "全桌累计 " + format(c)),
  );
  await click(h, "下一步：分摊优惠");
  await click(h, "高级费用 · 已设");
  await extra.selectOption("0");
  await click(h, "应用并试算");
  await checkAmounts(h, ".cards article h2", expected.map(format));
  await shot(h, "a04-balanced");
  await reviewBill(h);
  const value = await save(h, "发布账单", "publish");
  assert.deepEqual(value.Bills[0].Due, expected);
  assert.deepEqual(value.Bills[0].Shares, preview.Shares);
  assert.equal((await read(m, id)).Bills[0].Due[1], 10000);
});

const fillParty = async (p) => {
  await p.goto(base + "/host/new");
  await p.getByLabel("聚会名称").fill("同学聚会");
  await p.getByLabel("我的昵称").fill("小林");
  await p.getByLabel("商圈").fill("南门");
};
const events = async (p) => (await p.request.get(endpoint)).json();

test("A05 首次直达创建页，写入后掉线，刷新再试只返回原场次", async (t) => {
  const p = await page(t, 390);
  await fillParty(p);
  let submitted, recorded;
  await p.route(
    endpoint,
    async (route) => {
      submitted = route.request().postDataJSON();
      const r = await route.fetch();
      assert.equal(r.status(), 200);
      recorded = await r.json();
      await route.abort("failed");
    },
    { times: 1 },
  );
  await click(p, "创建聚会并邀请");
  await p.getByText(/创建结果待确认/).waitFor();
  assert.equal((await events(p)).length, 1);
  assert.match(submitted.RequestID, /^[a-f0-9]{32}$/);
  await p.reload();
  await p.getByText(/创建结果待确认/).waitFor();
  await shot(p, "a05-retry");
  await click(p, "放弃重试");
  await click(p, "保留请求");
  const retry = p.waitForRequest(
    (r) => r.url() === endpoint && r.method() === "POST",
  );
  await click(p, "核对并重试");
  assert.deepEqual((await retry).postDataJSON(), submitted);
  await p.waitForURL(base + "/host/" + recorded.ID);
  assert.equal(await p.locator(".code").innerText(), recorded.Code);
  assert.equal((await events(p)).length, 1);
  await p.goto(base + "/host");
  await p.locator(".event-entry").first().waitFor();
  await p
    .locator(".event-list")
    .screenshot({ path: "test-results/repairs/a05-one.png" });
  await fillParty(p);
  const another = p.waitForRequest(
    (r) => r.url() === endpoint && r.method() === "POST",
  );
  await click(p, "创建聚会并邀请");
  await p.locator(".code").waitFor();
  assert.notEqual(
    (await another).postDataJSON().RequestID,
    submitted.RequestID,
  );
  const all = await events(p);
  assert.equal(all.length, 2);
  assert.notEqual(all[0].ID, all[1].ID);
});

test("A05 发送前断线，重连创建一次，主动放弃后保留输入", async (t) => {
  const p = await page(t);
  await fillParty(p);
  await p.context().setOffline(true);
  await click(p, "创建聚会并邀请");
  await p.getByText(/创建结果待确认/).waitFor();
  await p.context().setOffline(false);
  await click(p, "放弃重试");
  await click(p, "确认放弃重试");
  assert.equal(await p.getByLabel("聚会名称").inputValue(), "同学聚会");
  await p.route(endpoint, (route) => route.abort("failed"), { times: 1 });
  await click(p, "创建聚会并邀请");
  await p.getByText(/创建结果待确认/).waitFor();
  assert.equal((await events(p)).length, 0);
  await click(p, "核对并重试");
  await p.locator(".code").waitFor();
  assert.equal((await events(p)).length, 1);
});

test("A05 并发重试只创建一次，不同内容或身份不能复用编号", async (t) => {
  const h = await page(t),
    stranger = await page(t);
  await events(h);
  await events(stranger);
  const RequestID = crypto.randomUUID().replaceAll("-", "");
  const payload = {
    Title: "同名聚会",
    Zone: "东门",
    Start: start,
    Budget: 9000,
    Profile: profile("小林"),
    RequestID,
  };
  const responses = await Promise.all(
    Array.from({ length: 6 }, () => post(h, "", payload)),
  );
  assert.equal(new Set(responses.map((r) => r.ID)).size, 1);
  assert.equal(new Set(responses.map((r) => r.Code)).size, 1);
  const first = responses[0];
  assert.equal(first.Revision, 1);
  const updated = await post(h, "/" + first.ID + "/info", {
    ...payload,
    Revision: 1,
    Title: "已更新聚会名",
  });
  const replay = await post(h, "", payload);
  assert.equal(replay.Title, "已更新聚会名");
  assert.equal(replay.Revision, updated.Revision);
  assert.equal((await events(h)).length, 1);
  assert.equal(
    (
      await h.request.post(endpoint, { data: { ...payload, Zone: "西门" } })
    ).status(),
    409,
  );
  assert.equal(
    (await stranger.request.post(endpoint, { data: payload })).status(),
    409,
  );
  assert.equal((await events(stranger)).length, 0);
  assert.equal(
    (
      await h.request.post(endpoint, {
        data: { ...payload, RequestID: "bad-id" },
      })
    ).status(),
    422,
  );
});

test("A05 五人示例回执中断也能恢复同一场练习", async (t) => {
  const h = await page(t);
  await h.goto(base + "/host");
  await h.locator(".hero").waitFor();
  let id;
  await h.route(endpoint, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const r = await route.fetch();
    id = (await r.json()).ID;
    await route.abort("failed");
  });
  await click(h, "载入五人示例");
  await h.getByText(/创建结果待确认/).waitFor();
  await h.unroute(endpoint);
  await h.reload();
  await click(h, "核对并重试");
  await h.waitForURL(base + "/host/" + id);
  assert.equal((await events(h)).length, 1);
});

test("A02 改账暂存时仅有一个错误金额，回到收款并刷新后仍能找回", async (t) => {
  const p = await page(t);
  await sampleFees(p);
  await reviewBill(p);
  const e = await save(p, "发布账单", "publish");
  await click(p, "修改分摊");
  await click(p, "下一步：分摊优惠");
  await click(p, "高级费用");
  await p.getByLabel("每人餐位费").fill("1.500");
  await p.keyboard.press("Escape");
  await click(p, "返回收款");
  await p.reload();
  await click(p, "继续改账");
  await click(p, "返回修正费用");
  await p.getByLabel("改账原因").fill("补记餐位");
  assert(
    await p.getByRole("button", { name: "确认并生成结算账单" }).isDisabled(),
  );
  assert.equal(await p.locator("dialog[open]").count(), 0);
  await click(p, "定位错误");
  assert.equal(await p.getByLabel("每人餐位费").inputValue(), "1.500");
  await p.getByLabel("每人餐位费").fill("1.50");
  await click(p, "应用并试算");
  await reviewBill(p);
  const next = await save(p, "发布账单", "publish");
  assert.equal(next.Bills.length, 2);
  assert.deepEqual(next.Bills[0], e.Bills[0]);
  assert.equal(next.Bills[1].SeatFee, 150);
  assert.equal(
    next.Bills[1].Due.reduce((a, b) => a + b, 0),
    34550,
  );
});
