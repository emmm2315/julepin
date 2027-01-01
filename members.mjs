import { reviewBill } from "./test-browser.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  base,
  page,
  click,
  shot,
  party,
  start,
  dish,
  read,
  post,
  profile,
} from "./ui-fixture.mjs";

const url = (id) => base + "/m/" + id;
const byButton = (p, name) => p.getByRole("button", { name, exact: true });
async function submit(p, button, op, status = 200) {
  const response = p.waitForResponse(
    (r) => r.url().endsWith("/" + op) && r.request().method() === "POST",
  );
  await click(p, button);
  const r = await response;
  assert.equal(r.status(), status, op);
  return r.json();
}

async function fits(p, widths = [320, 360, 390, 768, 1024, 1366]) {
  for (const width of widths) {
    await p.setViewportSize({ width, height: 844 });
    const layout = await p.evaluate(() => ({
      page: document.documentElement.scrollWidth,
      clipped: Array.from(
        document.querySelectorAll(
          "button, h1, h2, .amount-line, .member-meta, dialog[open]",
        ),
      )
        .filter((x) => x.clientWidth > 0 && x.scrollWidth > x.clientWidth + 2)
        .map((x) => x.innerText.slice(0, 35)),
    }));
    assert.equal(layout.page, width, "page overflow at " + width);
    assert.deepEqual(
      layout.clipped,
      [],
      "clipped controls at " + width + " " + layout.clipped,
    );
  }
  await p.setViewportSize({ width: 390, height: 844 });
}

async function settlement(t, feeOnly = false) {
  const s = await party(t);
  const { h, m, id, send, order } = s;
  await order();
  await send(h, "order", {
    Order: [
      { ...dish(1800), Name: "未参与的菜", Note: "发起人备注" },
      dish(2800),
      dish(4200),
    ],
    Reservation: { Guests: 2, Arrival: start },
  });
  const { Order } = await read(h, id);
  const Draft = {
    Lines: Order.map((l, i) => ({
      ...l,
      Weights: [1, Number(i !== 0 && !feeOnly)],
    })),
    Total: 8800,
    SeatFee: 200,
  };
  await send(h, "receipt", { Draft });
  await send(h, "publish", { Draft });
  await m.goto(url(id));
  await m.getByText(/个人凭证/).waitFor();
  return { ...s, Draft };
}

test("邀请链接核对身份、重复加入、停止邀请和再次开放", async (t) => {
  const { m, h, Code, id, send } = await party(t);
  const fresh = await page(t, 390);
  await fresh.goto(base + "/join");
  const code = fresh.getByLabel("邀请码");
  await code.fill("123");
  await fresh.getByText(/请输入 10 位/).waitFor();
  assert.equal(await byButton(fresh, "确认加入").count(), 0);
  await code.fill(base + "/join?code=" + Code.toLowerCase() + "&src=test");
  await fresh.getByLabel("我的昵称").fill("晓雪");
  await code.fill(base + "/join?code=" + Code);
  assert.equal(await fresh.getByLabel("我的昵称").inputValue(), "晓雪");
  await fresh.getByLabel("提前离场").check();
  await fresh.getByLabel("预计离场时间").fill(start.slice(0, 11) + "17:00");
  assert(await byButton(fresh, "确认加入").isDisabled());
  await fresh.getByLabel("预计离场时间").fill(start.slice(0, 11) + "21:00");
  await fits(fresh);
  await send(h, "start", {
    Shops: [
      { Name: "火锅", Price: 9000 },
      { Name: "烤肉", Price: 10000 },
    ],
  });
  const invite = base + "/join?code=" + Code;
  await m.goto(invite);
  await m.getByText("你已加入这场聚会").waitFor();
  assert.equal(
    await m.getByRole("link", { name: "回到聚会" }).getAttribute("href"),
    "/m/" + id,
  );
  await fresh.goto(invite);
  await fresh.getByText("本场已结束邀请").waitFor();
  assert.equal(await byButton(fresh, "确认加入").count(), 0);
  await send(h, "reopen");
  await click(fresh, "重新核对邀请");
  assert.equal(await fresh.getByLabel("我的昵称").inputValue(), "晓雪");
  await click(fresh, "确认加入");
  await fresh.waitForURL(url(id));
  assert.equal((await read(h, id)).Members.length, 3);
});

test("偏好和餐厅草稿在断线、重试、刷新和提交之间互不覆盖", async (t) => {
  const { m, h, id } = await party(t);
  await m.goto(url(id));
  await m.getByLabel("我的昵称").fill(" 林一 ");
  assert(await byButton(m, "保存偏好").isDisabled());
  await m.getByLabel("我的昵称").fill("小雪");
  await m.getByLabel("其他饮食要求").fill("不要香葱");
  await click(m, "不吃花生");
  await m.getByLabel("餐厅名称").fill("小街火锅");
  await m.getByLabel("人均（元）").fill("120.009");
  assert(await byButton(m, "提交餐厅提名").isDisabled());
  await m.context().setOffline(true);
  await click(m, "保存偏好");
  await m.getByText(/本次提交尚未确认/).waitFor();
  await m.context().setOffline(false);
  await click(m, "重试");
  await m.reload();
  assert.equal(await m.getByLabel("其他饮食要求").inputValue(), "不要香葱");
  assert.equal(await m.getByLabel("餐厅名称").inputValue(), "小街火锅");
  assert.equal(await m.getByLabel("人均（元）").inputValue(), "120.009");
  assert.equal(
    await byButton(m, "不吃花生").getAttribute("aria-pressed"),
    "true",
  );
  await m.getByLabel("人均（元）").fill("130.25");
  await m.getByText(/人均超出预算 ¥10.25/).waitFor();
  await fits(m);
  await submit(m, "提交餐厅提名", "nominate");
  await m.reload();
  await m.locator("#preferences .member-draft").waitFor();
  assert.equal(await m.locator("#suggestion .member-draft").count(), 0);
  await submit(m, "保存偏好", "preferences");
  await m.reload();
  await m.getByLabel("我的昵称").waitFor();
  assert.equal(await m.locator(".member-draft").count(), 0);
  const saved = (await read(h, id)).Members[1];
  assert.equal(saved.Note, "不要香葱");
  assert.equal(saved.Nomination.Price, 13025);
});

test("同一成员两个窗口修改相同表单，必须选择保留的内容", async (t) => {
  const { h, m, id } = await party(t);
  const other = await m.context().newPage();
  await Promise.all([m.goto(url(id)), other.goto(url(id))]);
  await m.getByLabel("餐厅名称").fill("面馆");
  await other.getByLabel("餐厅名称").fill("山城火锅");
  for (const p of [m, other]) await p.getByLabel("人均（元）").fill("72");
  await submit(m, "提交餐厅提名", "nominate");
  await other.reload();
  await other.getByText(/另一窗口更新/).waitFor();
  assert(await byButton(other, "提交餐厅提名").isDisabled());
  assert.equal((await read(h, id)).Members[1].Nomination.Name, "面馆");
  await shot(other, "member-conflict");
  await click(other, "保留本页内容");
  await submit(other, "提交餐厅提名", "nominate");
  assert.equal((await read(h, id)).Members[1].Nomination.Name, "山城火锅");
  await m.reload();
  await m.getByLabel("餐厅名称").fill("茶馆");
  const conflict = await sendNomination(other, id, "家常菜", 2);
  assert.equal(conflict.status(), 200);
  const stale = await sendNomination(other, id, "旧稿", 2);
  assert.equal(stale.status(), 409);
  await m.reload();
  await click(m, "采用最新内容");
  assert.equal(await m.getByLabel("餐厅名称").inputValue(), "家常菜");
});

function sendNomination(p, id, name, version) {
  return p.request.post(base + "/api/v1/events/" + id + "/nominate", {
    data: { FormVersion: version, Shops: [{ Name: name, Price: 7200 }] },
  });
}

test("12 家候选可筛预算和排序，选店、改投、撤回都使用原序号", async (t) => {
  const { h, m, id, send } = await party(t);
  const Shops = Array.from({ length: 12 }, (_, i) => ({
    Name: "火锅店" + (i + 1),
    Photo: "pot",
    Place: "南门" + (i + 1) + "号",
    Price: 20000 - 1000 * i,
  }));
  await send(h, "start", { Shops });
  await m.goto(url(id));
  await m.getByText("投给这家").waitFor();
  await fits(m);
  await click(m, "对比 12 家");
  await click(m, "预算内 4 家");
  await click(m, "价格从低到高");
  const rows = m.locator("dialog .shop-list button");
  assert.equal(await rows.count(), 4);
  assert.match(await rows.first().innerText(), /火锅店12/);
  await fits(m);
  await rows.first().click();
  assert.equal((await read(h, id)).Members[1].Vote, 0);
  await submit(m, "投给这家", "vote");
  assert.equal((await read(h, id)).Members[1].Vote, 12);
  await m.reload();
  await m.getByText("已选这家", { exact: true }).waitFor();
  await byButton(m, "上一家餐厅").focus();
  await m.keyboard.press("ArrowRight");
  await submit(m, "改投这家", "vote");
  assert.equal((await read(h, id)).Members[1].Vote, 1);
  await submit(m, "撤销投票", "vote");
  assert.equal((await read(h, id)).Members[1].Vote, 0);
});

test("点菜小计实时联动，保留错误输入，金额精度和整行上限一致", async (t) => {
  const { m, h, id, order } = await party(t);
  await order();
  await m.goto(url(id));
  await m.getByLabel("菜名").fill("鲜虾饺");
  await m.getByLabel("想点几份").fill("2");
  const price = m.getByLabel(/预计单价/);
  await price.fill("20.990");
  assert(await byButton(m, "提交点菜心愿").isDisabled());
  await price.fill("60000");
  await m.getByText(/预计小计不能超过/).waitFor();
  await m.reload();
  assert.equal(await price.inputValue(), "60000");
  assert(await byButton(m, "提交点菜心愿").isDisabled());
  await price.fill("20.99");
  await m.getByText("预计小计 ¥41.98").waitFor();
  await submit(m, "提交点菜心愿", "wish");
  const row = (await read(h, id)).Members[1].Wish;
  assert.equal(row.Qty, 2);
  assert.equal(row.Amount, 2099);
  await price.fill("");
  await submit(m, "提交点菜心愿", "wish");
  assert.equal((await read(h, id)).Members[1].Wish.Amount, 0);
});

test("仅分摊餐位费也能提出异议，返回数据中不含其他人的菜名和备注", async (t) => {
  const { m, h, id, send } = await settlement(t, true);
  const payload = JSON.stringify(await read(m, id));
  assert.doesNotMatch(payload, /未参与的菜|发起人备注|菌菇拼盘/);
  await clickSummary(m);
  const choices = m.getByLabel("消费明细");
  assert.deepEqual(
    await choices
      .locator("option")
      .evaluateAll((rows) => rows.map((x) => x.value)),
    ["", "service", "rebate", "total"],
  );
  await choices.selectOption("service");
  await m.getByLabel("异议说明").fill("请核对餐位费");
  await click(m, "提交异议");
  await m
    .locator("dialog[open]")
    .getByText(/餐位及附加费/)
    .waitFor();
  await submit(m, "提交并查看修正", "dispute");
  await m.getByText("等待处理").waitFor();
  assert.match((await read(h, id)).Members[1].Issue, /餐位及附加费 · 2.00 元/);
  await send(h, "resolve", { Index: 1, Text: "和商家核对过了" });
  await m.reload();
  await m.getByText(/和商家核对过了/).waitFor();
  assert.equal(await m.getByLabel("异议说明").inputValue(), "");
});

const clickSummary = (m) =>
  m.getByText("对明细有异议", { exact: true }).click();

test("同名菜按账单行号区分，待提交的异议遇到改账必须重新选项", async (t) => {
  const { h, m, id, send, Draft } = await settlement(t);
  await clickSummary(m);
  const target = m.getByLabel("消费明细");
  await target.selectOption("2");
  await m.getByLabel("异议说明").fill("第二份没有吃");
  await m.reload();
  assert.equal(await target.inputValue(), "2");
  const changed = structuredClone(Draft);
  changed.Lines[1].Weights = [1, 0];
  changed.SeatFee = 250;
  await send(h, "publish", { Draft: changed, Text: "调整拼盘和餐位费" });
  await m.reload();
  await m.getByText(/账单已更新，请重新选择明细/).waitFor();
  assert(await byButton(m, "提交异议").isDisabled());
  await click(m, "保留说明并重选");
  assert.equal(await m.getByLabel("异议说明").inputValue(), "第二份没有吃");
  assert.equal(await target.inputValue(), "");
  await m.getByText("查看历次明细").click();
  const diff = await m.locator(".bill-change").first().innerText();
  assert.match(diff, /第 2 行 · 菌菇拼盘/);
  assert.match(diff, /−¥14.00/);
  assert.match(diff, /\+¥0.50/);
  assert.doesNotMatch(
    JSON.stringify(await read(m, id)),
    /未参与的菜|发起人备注/,
  );
  await target.selectOption("2");
  await click(m, "提交异议");
  await submit(m, "提交并查看修正", "dispute");
  assert.match(
    (await read(h, id)).Members[1].Issue,
    /第 3 行 菌菇拼盘 · 个人 21.00 元/,
  );
});

test("自报转账可撤回，正在确认时遇到部分到账必须重新核对", async (t) => {
  const { m, h, id, send } = await settlement(t);
  await fits(m);
  await click(m, "标记已转账 ¥37.00");
  await submit(m, "确认标记已付", "transfer");
  await click(m, "撤回标记");
  await click(m, "取消");
  await click(m, "撤回标记");
  await submit(m, "确认撤回", "withdraw-transfer");
  const current = await read(h, id);
  assert.equal(current.Members[1].Reported, 0);
  assert.equal(current.Members[1].Paid, 0);
  assert.equal(current.Ledger, null);
  await click(m, "标记已转账 ¥37.00");
  await send(h, "paid", { Index: 1, Text: "现场收款", Payment: 1000 });
  await m.getByText(/你的账单或收款状态已变化/).waitFor();
  assert.equal(await m.locator("dialog[open]").count(), 0);
  await click(m, "标记已转账 ¥27.00");
  await submit(m, "确认标记已付", "transfer");
  await send(h, "paid", { Index: 1, Text: "核对实收" });
  await m.reload();
  await m.getByText("已结清", { exact: true }).waitFor();
  assert.equal(await byButton(m, "撤回标记").count(), 0);
  assert.equal((await read(h, id)).Members[1].Paid, 3700);
});

test("归档评价草稿可恢复，提交后以最新评价为准", async (t) => {
  const { m, h, id, send } = await settlement(t);
  await send(h, "collect", { Value: 9200 });
  await send(h, "archive");
  await m.reload();
  await m.getByLabel("满意度").selectOption("4");
  await m.getByLabel("用餐感受").fill("小聚顺利");
  await m.reload();
  assert.equal(await m.getByLabel("满意度").inputValue(), "4");
  assert.equal(await m.getByLabel("用餐感受").inputValue(), "小聚顺利");
  await submit(m, "保存评价", "review");
  await m.reload();
  await m.getByText(/已评价 · 4 星/).waitFor();
  assert.equal(await m.locator(".member-draft").count(), 0);
  assert.equal((await read(h, id)).Members[1].Review, "小聚顺利");
});

test("发起人填错金额后可以直接点选相同档位恢复", async (t) => {
  const h = await page(t);
  await h.goto(base + "/host/new");
  const value = h.getByLabel(/人均预算上限/);
  await value.fill("120.009");
  await h.getByText(/最多两位小数/).waitFor();
  await click(h, "¥120");
  assert.equal(await value.inputValue(), "120");
  assert(await value.evaluate((el) => el.validity.valid));
});
test("重置个人表单同时清除旧值残留的校验错误", async (t) => {
  const { m, id } = await party(t);
  await m.goto(url(id));
  const nick = m.getByLabel("我的昵称");
  await nick.fill("   ");
  await m.getByText("不能只填写空格").waitFor();
  await click(m.locator("#preferences"), "重置");
  assert.equal(await nick.inputValue(), "阿杰");
  assert.equal(await nick.evaluate((el) => el.validationMessage), "");
  assert.equal(await m.locator("#preferences .native-error").count(), 0);
});

test("改账草稿跨步骤和刷新恢复，合并另一窗口的变更不改写已收金额", async (t) => {
  const { h, id, send, Draft, url } = await settlement(t);
  await send(h, "paid", { Index: 1, Payment: 1000, Text: "现金" });
  await h.goto(url);
  await click(h, "修改分摊");
  await click(h, "下一步：分摊优惠");
  const cause = h.getByLabel("改账原因");
  await cause.fill("补录每人三元五角的餐位费");
  await click(h, "高级费用");
  await h.getByLabel("每人餐位费").fill("3.5");
  await click(h, "应用并试算");
  await click(h, "返回调整分账");
  await click(h, "下一步：分摊优惠");
  assert.equal(await cause.inputValue(), "补录每人三元五角的餐位费");
  await send(h, "publish", {
    Draft: { ...Draft, Discount: 100 },
    Text: "补录一元优惠",
  });
  const compare = h.getByRole("dialog", { name: "核对改账草稿" });
  await compare.waitFor();
  assert.match(await compare.innerText(), /补录每人三元五角的餐位费/);
  await shot(h, "revision-merge");
  await click(h, "合并到本页");
  await click(h, "返回收款");
  await h.reload();
  await click(h, "继续改账");
  await click(h, "下一步：分摊优惠");
  assert.equal(await cause.inputValue(), "补录每人三元五角的餐位费");
  await click(h, "高级费用");
  assert.equal(await h.getByLabel("每人餐位费").inputValue(), "3.5");
  assert.equal(await h.getByLabel("优惠（元）").inputValue(), "1");
  await click(h, "应用并试算");
  await reviewBill(h);
  const result = await submit(h, "发布账单", "publish");
  assert.equal(result.Bills.length, 3);
  assert.equal(result.Members[1].Paid, 1000);
  assert.equal(result.Ledger.length, 1);
  assert.equal(
    result.Bills[2].Due.reduce((a, b) => a + b),
    9400,
  );
  await h.reload();
  await h.locator(".badge").first().waitFor();
  assert.equal(await byButton(h, "继续改账").count(), 0);
  assert.equal((await read(h, id)).Bills.length, 3);
});

test("改账意见冲突先选版本，归档前明确处理未提交的草稿", async (t) => {
  const { h, id, url, send, Draft } = await settlement(t);
  await h.goto(url);
  await click(h, "修改分摊");
  await click(h, "下一步：分摊优惠");
  await click(h, "高级费用");
  await h.getByLabel("每人餐位费").fill("3");
  await send(h, "publish", {
    Draft: { ...Draft, SeatFee: 400 },
    Text: "餐位费四元",
  });
  await h.getByText("双方都修改过").waitFor();
  assert(await byButton(h, "合并到本页").isDisabled());
  await h.locator('dialog input[value="local"]').check();
  await click(h, "合并到本页");
  await click(h, "返回收款");
  await send(h, "collect", { Value: 9600 });
  await h.reload();
  await click(h, "结清并归档");
  assert(await byButton(h, "确认归档").isDisabled());
  await click(h, "取消");
  await click(h, "放弃草稿");
  await click(h, "保留草稿");
  await click(h, "放弃草稿");
  await click(h, "确认放弃");
  await click(h, "结清并归档");
  const v = await submit(h, "确认归档", "archive");
  assert.equal(v.Stage, "归档");
  const e = await read(h, id);
  assert.equal(e.Draft.SeatFee, 400);
  assert.equal(e.Bills.length, 2);
});

test("重选同一优惠和餐位档位只清除相应的金额错误", async (t) => {
  const h = await page(t);
  await h.goto(base + "/host");
  await click(h, "载入五人示例");
  await click(h, "按原票修正酒水为 ¥76");
  await click(h, "确认小票并分账");
  await click(h, "下一步：分摊优惠");
  await click(h, "高级费用");
  const discount = h.getByLabel("优惠（元）").first();
  const extra = h.getByLabel("附加费（元，均摊）");
  await extra.fill("3.999");
  await discount.fill("40.000");
  await h.keyboard.press("Escape");
  await click(h, "更换优惠");
  await h.locator("dialog").getByText("满 300 减 40", { exact: true }).click();
  await click(h, "定位错误");
  assert.equal(await discount.inputValue(), "40");
  assert.equal(await extra.inputValue(), "3.999");
  assert.equal(await extra.evaluate((el) => el.validity.valid), false);
  await extra.fill("3.99");
  const seat = h.getByLabel("每人餐位费");
  await seat.fill("1.555");
  assert(!(await seat.evaluate((el) => el.validity.valid)));
  await h.keyboard.press("Escape");
  await h.getByText("调单价", { exact: true }).click();
  await click(h, "¥1.5/人");
  await click(h, "应用餐位费 ¥7.50");
  await byButton(h, "高级费用 · 已设").click();
  assert.equal(await seat.inputValue(), "1.5");
  assert(await seat.evaluate((el) => el.validity.valid));
  assert.equal(await extra.inputValue(), "3.99");
  await click(h, "应用并试算");
  await reviewBill(h);
  await byButton(h, "发布账单").waitFor();
});

test("首页分开统计实际聚会和练习，优先本人待投票，搜索命中已选餐厅", async (t) => {
  const { h, m, id, send } = await settlement(t);
  const sample = await post(m, "", { Example: true });
  const poll = await post(m, "", {
    Title: "跨年选店",
    Zone: "南门",
    Start: start,
    Budget: 9000,
    Profile: profile("小雪"),
  });
  const opened = await post(m, "/" + poll.ID + "/start", {
    Revision: poll.Revision,
    Shops: [
      { Name: "尚未选定的餐厅", Price: 4500 },
      { Name: "面馆", Price: 4800 },
    ],
  });
  const later = await post(m, "", {
    Title: "聚餐预告",
    Zone: "西门",
    Start: start,
    Budget: 8000,
    Profile: profile("小雪"),
  });
  await post(m, "", { Example: true });
  await m.goto(base + "/host");
  const hero = m.locator(".hero");
  await hero.getByRole("link", { name: "去投票" }).waitFor();
  assert.equal(
    await hero.locator(".primary").evaluate((a) => a.href),
    url(poll.ID),
  );
  const rows = m.locator("a.event-entry");
  assert.equal(await rows.count(), 3);
  const stats = m.locator(".stats button b");
  assert.deepEqual(await stats.allTextContents(), ["2 场", "1 场", "0 场"]);
  const search = m.getByLabel("搜索聚会、商圈或餐厅");
  await search.fill(" 尚未选定的餐厅 ");
  assert.equal(await rows.count(), 0);
  await search.fill(" 松林小馆 ");
  assert.equal(await rows.count(), 1);
  assert.equal(await rows.first().evaluate((a) => a.href), url(id));
  await click(m, "清除搜索");
  assert.equal(
    await rows.filter({ hasText: later.Title }).getAttribute("href"),
    "/host/" + later.ID,
  );
  await m.locator(".segments button").filter({ hasText: "示例" }).click();
  assert.equal(await rows.count(), 2);
  assert.match(await rows.last().innerText(), new RegExp("#" + sample.ID));
  await fits(m, [320, 360, 390, 414, 768, 825, 1024, 1366]);
  await m.locator(".stats button").filter({ hasText: "待结算" }).click();
  assert.equal(await rows.count(), 1);
  await post(m, "/" + poll.ID + "/vote", {
    Revision: opened.Revision,
    Round: opened.Round,
    Value: 1,
  });
  await m.reload();
  await hero.getByRole("link", { name: "查看凭证" }).waitFor();
  assert.equal(await hero.locator(".primary").evaluate((a) => a.href), url(id));
  await send(h, "collect", { Value: 9200 });
  await send(h, "archive");
  await m.reload();
  await m.locator(".stats").getByText("1 场").waitFor();
  assert.deepEqual(await stats.allTextContents(), ["2 场", "0 场", "1 场"]);
  await m.locator(".stats button").filter({ hasText: "已归档" }).click();
  assert.equal(await rows.count(), 1);
  assert.equal(await rows.first().evaluate((a) => a.href), url(id));
});

test("个人合计不变但费用明细变动，成员需重新确认", async (t) => {
  const { h, m, id, Draft, send } = await settlement(t);
  await submit(m, "确认账单", "confirm");
  await send(h, "publish", {
    Draft: { ...Draft, SeatFee: 300, Discount: 200, Equal: true },
    Text: "餐位费与优惠同时调整",
  });
  await m.reload();
  await m.getByText(/应付不变，明细有调整/).waitFor();
  assert(await byButton(m, "确认账单").isEnabled());
  await m.getByText("查看历次明细").click();
  const first = m.locator(".bill-change").first();
  assert.match(await first.innerText(), /\+¥1.00/);
  assert.match(await first.innerText(), /−¥1.00/);
  const e = await read(h, id);
  assert.deepEqual(e.Bills[0].Due, e.Bills[1].Due);
  assert.equal(e.Members[1].Confirmed, false);
});
