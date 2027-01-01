import { test } from "node:test";
import assert from "node:assert/strict";
import { base, page, click, read, shot } from "./ui-fixture.mjs";
import { checkAmounts, reviewBill } from "./test-browser.mjs";

const button = (p, name) => p.getByRole("button", { name, exact: true });
const generate = (p) => button(p, "确认并生成结算账单");
const preview = "**/events/*/preview";
const amount = (p, value) =>
  checkAmounts(p, ".fees-page .dock strong", ["实付合计　" + value]);
async function ticket(t, width = 1366) {
  const p = await page(t, width);
  await p.goto(base + "/host");
  await click(p, "载入五人示例");
  await p.locator(".focusline").waitFor();
  return p;
}
async function split(t) {
  const p = await ticket(t);
  await click(p, "按原票修正酒水为 ¥76");
  await click(p, "确认小票并分账");
  await p.locator(".people").waitFor();
  return p;
}
async function fees(t) {
  const p = await split(t);
  await click(p, "下一步：分摊优惠");
  await amount(p, "¥338.00");
  return p;
}

// Compare both the request and every amount in the confirmation dialog with
// the bill actually stored by the server. A successful HTTP status alone is
// insufficient if a different draft or a stale preview was used.
async function publish(p, expected, verifiedRequest) {
  const dialog = p.getByRole("dialog", { name: "确认生成结算账单" });
  await dialog.waitFor();
  const fmt = (v) => "¥" + (v / 100).toFixed(2);
  assert.equal(await dialog.locator("p b").innerText(), fmt(expected));
  const shares = await dialog.locator(".proofline b").allTextContents();
  const response = p.waitForResponse((r) => r.url().endsWith("/publish"));
  await click(p, "发布账单");
  const result = await response;
  assert.equal(result.status(), 200);
  const request = result.request().postDataJSON();
  assert.equal(request.Revision, verifiedRequest.Revision);
  assert.deepEqual(request.Draft, verifiedRequest.Draft);
  const bill = (await result.json()).Bills.at(-1);
  assert.equal(
    bill.Due.reduce((a, b) => a + b),
    expected,
  );
  assert.deepEqual(shares, bill.Due.map(fmt));
  return bill;
}

test("P07 放大原票后行内改价，非法原文不可被回车、失焦或其他行绕过", async (t) => {
  const p = await ticket(t, 390);
  await click(p, "放大查看");
  await click(p, "高清放大 118%");
  await p.locator(".p07-zoom-row").filter({ hasText: "精酿啤酒" }).click();
  assert.equal(await p.locator("dialog[open]").count(), 0);
  const price = p.getByLabel("行内修改金额");
  for (const raw of ["76.001", "76元", "-3", "0", "", "100000.01"]) {
    await price.fill(raw);
    await price.press("Enter");
    await price.blur();
    assert.equal(await price.inputValue(), raw);
    assert.equal(await price.getAttribute("aria-invalid"), "true");
    assert(await button(p, "完成").isDisabled());
    assert(await p.locator(".ticketlist .dish").first().isDisabled());
    assert(await p.locator(".focusline [role=alert]").isVisible());
  }
  await price.fill("76.001");
  await shot(p, "inline-precision");
  await price.fill("76.00");
  await price.press("Enter");
  await click(p, "修改金额");
  await price.fill("76.001");
  assert(await button(p, "确认小票并分账").isDisabled());
  await click(p, "取消");
  await click(p, "确认小票并分账");
  await p.locator(".people").waitFor();
  const e = await read(p, +p.url().split("/").at(-1));
  assert.equal(e.Draft.Lines[3].Amount, 7600);
});

test("P07 同价增删不能冒充匹配，原票补回和撤销保持行身份", async (t) => {
  const p = await ticket(t);
  await click(p, "按原票修正酒水为 ¥76");
  const first = p.locator("button.ticketrow").first();
  await first.click();
  await click(p, "删除");
  await click(p, "＋ 新增明细");
  await p.getByLabel("菜名").fill("锅底加料");
  for (const name of ["6", "8"]) await click(p, name);
  await click(p, "完成");
  await p.getByText(/合计相符，5 项已自动核对 · 2 项待确认/).waitFor();
  await click(p, "核对差异（2）");
  const review = p.getByRole("dialog");
  assert.match(await review.innerText(), /移除原单第 1 行/);
  assert.match(await review.innerText(), /新增第 6 项/);
  await click(p, "返回修正");
  await click(p, "撤销");
  await first.click();
  await click(p, "完成");
  await p.getByText("已核对一致 · 可直接进入分账").waitFor();
  await click(p, "确认小票并分账");
  await p.locator(".people").waitFor();
  const { Draft } = await read(p, +p.url().split("/").at(-1));
  assert.deepEqual(
    Draft.Lines.map((l) => l.Source),
    [2, 3, 4, 5, 6, 1],
  );
});

test("P08 转瓶、撤销、取消拖拽及在空白处松手不误删", async (t) => {
  const p = await split(t);
  const card = (j) => p.locator('.player[data-drop-member="' + j + '"]');
  const counts = () => p.locator(".p08-stepper-pill").allInnerTexts();
  await card(1).dragTo(card(3));
  assert.deepEqual(
    (await counts()).map((x) => x.trim()),
    ["1 瓶", "3 瓶"],
  );
  await p.keyboard.press("Control+z");
  assert.deepEqual(
    (await counts()).map((x) => x.trim()),
    ["2 瓶", "2 瓶"],
  );
  await card(1).dragTo(p.locator(".title h1").first());
  assert.deepEqual(
    (await counts()).map((x) => x.trim()),
    ["2 瓶", "2 瓶"],
  );
  await card(1).hover();
  await p.mouse.down();
  await p.locator(".p08-dish-col").hover();
  await p.locator(".p08-drag-ghost").waitFor();
  await p.keyboard.press("Escape");
  await p.mouse.up();
  assert.deepEqual(
    (await counts()).map((x) => x.trim()),
    ["2 瓶", "2 瓶"],
  );
  await p.locator(".desk .dish").first().click();
  await click(p, "切换为按份分配");
  assert.doesNotMatch(
    await p.locator(".tray").innerText(),
    /本项酒水|饮酒成员|各 2 瓶/,
  );
  await p.getByRole("button", { name: /林一减少 1 份/ }).click();
  await p.getByRole("button", { name: /先分完/ }).click();
  await click(p, "一键补齐");
  await button(p, "下一步：分摊优惠").waitFor();
});

test("P09 后续试算中断时保留旧数值，恢复后仅可发布最新餐位费", async (t) => {
  const p = await fees(t);
  const id = +p.url().split("/").at(-1);
  let sent = 0;
  p.on("request", (r) => {
    if (r.url().endsWith("/publish")) sent++;
  });
  await p.route(preview, (r) => r.abort("failed"));
  await click(p, "开启餐位费");
  assert(await generate(p).isDisabled());
  await button(p, "重新试算").waitFor();
  await amount(p, "¥338.00");
  await p.getByText("试算失败 · 仅供参考").waitFor();
  assert(await generate(p).isDisabled());
  assert(await button(p, "对比两种分法").isDisabled());
  await generate(p).evaluate((button) => button.click());
  assert.equal(await p.locator("dialog[open]").count(), 0);
  assert.equal(sent, 0);
  assert.equal((await read(p, id)).Bills, null);
  await shot(p, "preview-failure");
  await p.unroute(preview);
  const verified = p.waitForRequest(
    (r) => r.url().endsWith("/preview") && !r.postDataJSON().Draft.Equal,
  );
  await click(p, "重新试算");
  await amount(p, "¥345.50");
  await reviewBill(p);
  await shot(p, "exact-amount");
  const bill = await publish(p, 34550, (await verified).postDataJSON());
  assert.equal(bill.SeatFee, 150);
  assert.equal(sent, 1);
});

test("P09 延迟试算被替换，过期响应不能回填；单价与五人合计保留到分", async (t) => {
  const p = await fees(t);
  const requested = [false, true].map((equal) =>
    p.waitForRequest(
      (r) =>
        r.url().endsWith("/preview") && r.postDataJSON().Draft.Equal === equal,
    ),
  );
  const pending = [];
  await p.route(preview, async (route) => {
    const draft = route.request().postDataJSON().Draft;
    if (draft.SeatFee !== 150) return route.continue();
    pending.push(route);
  });
  await click(p, "开启餐位费");
  await Promise.all(requested);
  assert(await generate(p).isDisabled());
  assert(await button(p, "对比两种分法").isDisabled());
  await p.getByText("调单价", { exact: true }).click();
  await p.keyboard.type("1.25");
  const verified = p.waitForRequest(
    (r) =>
      r.url().endsWith("/preview") &&
      !r.postDataJSON().Draft.Equal &&
      r.postDataJSON().Draft.SeatFee === 125,
  );
  await click(p, "应用餐位费 ¥6.25");
  await amount(p, "¥344.25");
  await Promise.all(pending.map((r) => r.continue()));
  const label = await p.locator(".p09-seat-tile").innerText();
  assert.match(label, /¥1\.25\/人/);
  assert.match(label, /\+¥6\.25/);
  await click(p, "对比两种分法");
  assert.equal(await p.locator("dialog .proofline").count(), 6);
  await click(p, "我知道了");
  await checkAmounts(p, ".fees-page .dark h1", ["¥344.25"]);
  await shot(p, "seat-125");
  await reviewBill(p);
  await publish(p, 34425, (await verified).postDataJSON());
});

test("P09 生成前换券需重新试算，失败不能跳过，重试后金额取新券", async (t) => {
  const p = await fees(t);
  await generate(p).click();
  await p.route(preview, (r) => r.abort("failed"));
  await p.getByRole("button", { name: /切换「满 350.*并生成账单/ }).click();
  await button(p, "重新试算").waitFor();
  assert.equal(await p.locator("dialog[open]").count(), 0);
  assert(await generate(p).isDisabled());
  assert(await button(p, "对比两种分法").isDisabled());
  await p.unroute(preview);
  const verified = p.waitForRequest(
    (r) => r.url().endsWith("/preview") && !r.postDataJSON().Draft.Equal,
  );
  await click(p, "重新试算");
  await reviewBill(p);
  const result = await publish(p, 33264, (await verified).postDataJSON());
  assert.equal(result.Discount, 4536);
});

test("P09 对比方案单独失败时清空旧对比，当前方案仍可发布", async (t) => {
  const p = await fees(t);
  await click(p, "对比两种分法");
  await p.locator("dialog .proofline").nth(5).waitFor();
  await click(p, "我知道了");
  await p.route(preview, (r) =>
    r.request().postDataJSON().Draft.Equal ? r.abort("failed") : r.continue(),
  );
  const verified = p.waitForRequest(
    (r) => r.url().endsWith("/preview") && !r.postDataJSON().Draft.Equal,
  );
  await click(p, "开启餐位费");
  await click(p, "对比两种分法");
  await p.getByText(/另一方案不可用/).waitFor();
  assert.equal(await p.locator("dialog .proofline").count(), 0);
  assert(await button(p, "切换为全员平分优惠").isDisabled());
  await click(p, "我知道了");
  await reviewBill(p);
  await publish(p, 34550, (await verified).postDataJSON());
});

test("P09 抹零、撕券及撤销相互联动，直接切换优惠时按新方案确认", async (t) => {
  const p = await fees(t);
  await p.getByRole("switch", { name: /结账抹零/ }).click();
  const tear = p.getByRole("button", { name: /撕开切换最优优惠.*多省 ¥6\.00/ });
  await tear.hover();
  const tip = p.getByRole("tooltip");
  await tip.waitFor();
  const box = await tip.boundingBox();
  assert(box.x >= 0 && box.x + box.width <= p.viewportSize().width);
  await tear.click();
  await amount(p, "¥332.00");
  await p
    .locator(".p08-floating-toast")
    .filter({ hasText: "多省 ¥6.00" })
    .waitFor();
  await click(p, "撤销");
  await amount(p, "¥338.00");
  await generate(p).click();
  const verified = p.waitForRequest(
    (r) => r.url().endsWith("/preview") && !r.postDataJSON().Draft.Equal,
  );
  await p.getByRole("button", { name: /切换「满 350.*并生成账单/ }).click();
  const result = await publish(p, 33200, (await verified).postDataJSON());
  assert.equal(result.Rounding, 64);
});

test("P07 软键盘和实体键盘输入到分，退格逐位纠正超额精度", async (t) => {
  const p = await ticket(t);
  await p.locator(".ticketlist .dish").first().click();
  await p.keyboard.type("66.009");
  await p
    .locator("dialog [role=alert]")
    .filter({ hasText: /最多两位小数/ })
    .waitFor();
  assert(await button(p, "完成").isDisabled());
  await click(p, "退格");
  await click(p, "完成");
  await p.getByText(/合计相符，4 项已自动核对 · 2 项待确认/).waitFor();
  await click(p, "校准票面总额");
  await p.keyboard.type("378.001");
  assert(await button(p, "应用票面总额").isDisabled());
  await p.keyboard.press("Backspace");
  await click(p, "应用票面总额");
  await click(p, "核对差异（2）");
  assert.equal(await p.locator(".review-item").count(), 2);
});

test("P09 手机餐位费可点按输入，非法金额不生效，档位和优惠上限可恢复", async (t) => {
  const p = await fees(t);
  await p.setViewportSize({ width: 320, height: 844 });
  await click(p, "满 350 打 8.8 折");
  await p.getByRole("dialog", { name: "选择本单优惠" }).waitFor();
  await p.keyboard.press("Escape");
  await p.getByText("调单价", { exact: true }).click();
  const seat = p.getByLabel("每人餐位费", { exact: true });
  await seat.fill("1.555");
  assert.equal(await seat.getAttribute("aria-invalid"), "true");
  assert.equal(await seat.evaluate((el) => getComputedStyle(el).opacity), "1");
  assert(await button(p, "应用餐位费").isDisabled());
  await seat.press("Enter");
  assert.equal(await seat.inputValue(), "1.555");
  await click(p, "¥1.5/人");
  assert.equal(await seat.inputValue(), "1.5");
  await seat.fill("1.25");
  await click(p, "应用餐位费 ¥6.25");
  await amount(p, "¥344.25");
  await click(p, "高级费用");
  await p.getByLabel("优惠（元）").fill("379");
  await p.keyboard.press("Escape");
  await button(p, "修正优惠").waitFor();
  assert(await button(p, "保存草稿").isDisabled());
  assert(await generate(p).isDisabled());
  await click(p, "返回调整分账");
  await click(p, "返回核票");
  await click(p, "修正优惠");
  await p.getByLabel("优惠（元）").fill("40");
  await click(p, "应用并试算");
  await amount(p, "¥344.25");
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth),
    320,
  );
});

test("P09 确认窗打开后另一窗口保存草稿，旧版本被拒后须同步重算", async (t) => {
  const p = await fees(t);
  const id = +p.url().split("/").at(-1);
  const before = await read(p, id);
  await reviewBill(p);
  const result = await p.request.post(
    base + "/api/v1/events/" + id + "/draft",
    {
      data: {
        Revision: before.Revision,
        Draft: { ...before.Draft, SeatFee: 125 },
      },
    },
  );
  assert.equal(result.status(), 200);
  const conflict = p.waitForResponse((r) => r.url().endsWith("/publish"));
  await click(p, "发布账单");
  assert.equal((await conflict).status(), 409);
  await button(p, "重新同步").waitFor();
  assert(await generate(p).isDisabled());
  assert.equal((await read(p, id)).Bills, null);
  await click(p, "重新同步");
  const verified = p.waitForRequest(
    (r) => r.url().endsWith("/preview") && !r.postDataJSON().Draft.Equal,
  );
  await click(p, "下一步：分摊优惠");
  await amount(p, "¥344.25");
  await reviewBill(p);
  await publish(p, 34425, (await verified).postDataJSON());
});
