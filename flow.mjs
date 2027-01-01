import { checkAmounts, launchBrowser, reviewBill } from "./test-browser.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
const browser = await launchBrowser();
const h = await browser.newPage({ viewport: { width: 1366, height: 768 } }),
  m = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
  });
const base = "http://127.0.0.1:" + (process.env.JULEPIN_TEST_PORT || "18681");
fs.mkdirSync("test-results", { recursive: true });
for (const p of [h, m]) {
  p.setDefaultTimeout(5500);
  p.on("pageerror", (e) => console.log("UI", e.message));
  p.on("response", async (r) => {
    if (r.status() >= 400)
      console.log(r.url(), r.status(), await r.text().catch(() => ""));
  });
}
const click = (p, s) => p.getByText(s, { exact: true }).first().click();
const fill = (p, s, v, i = 0) => p.getByLabel(s).nth(i).fill(v);
const shot = (p, s) =>
  p.screenshot({ path: "test-results/" + s + ".png", fullPage: true });
try {
  await h.goto(base + "/host");
  await h.waitForSelector(".hero");
  await shot(h, "home");
  await click(h, "发起新聚会");
  await fill(h, "聚会名称", "冬日小聚");
  await fill(h, "商圈", "大学城南门");
  await fill(h, "我的昵称", "林一");
  await click(h, "今晚喝酒");
  await h.reload();
  await h.getByText("已恢复本页草稿").waitFor();
  assert.equal(await h.getByLabel("聚会名称").inputValue(), "冬日小聚");
  await fill(h, "人均预算上限", "120.009");
  await h.getByText(/最多两位小数/).waitFor();
  assert.equal(await h.getByLabel("人均预算上限").inputValue(), "120.009");
  await fill(h, "人均预算上限", "120");
  await shot(h, "create");
  const creating = h.waitForRequest(
    (r) => r.url() === base + "/api/v1/events" && r.method() === "POST",
  );
  await click(h, "创建聚会并邀请");
  const initial = (await creating).postDataJSON();
  assert.match(initial.RequestID, /^[0-9a-f]{32}$/);
  fs.writeFileSync("test-results/creation.json", JSON.stringify(initial));
  const code = await h.locator(".code").innerText();
  await m.goto(base + "/join?code=" + code);
  await fill(m, "我的昵称", "阿杰");
  await m.locator(".invite-card").waitFor();
  assert.match(await m.locator(".invite-card").innerText(), /冬日小聚/);
  await shot(m, "join");
  await click(m, "确认加入");
  await m.getByText("保存偏好").waitFor();
  await fill(m, "餐厅名称", "老街烧烤");
  await fill(m, "人均（元）", "60");
  await click(m, "提交餐厅提名");
  await m.getByText(/已提交 老街烧烤/).waitFor();
  await h.reload();
  await click(h, "加入候选");
  await click(h, "追加示例餐厅");
  assert.equal(await h.getByLabel("店名").first().inputValue(), "老街烧烤");
  await fill(h, "店名", "老街烧烤", 1);
  assert(await h.getByText("开始投票", { exact: true }).isDisabled());
  await fill(h, "店名", "山城老巷火锅", 1);
  await click(h, "开始投票");
  await click(h, "去投票");
  await click(h, "投给这家");
  await click(m, "投给这家");
  await m.getByText("已选这家").waitFor();
  await shot(m, "vote");
  await click(h, "返回工作台");
  await click(h, "锁定餐厅");
  await fill(m, "菜名", "牛肉");
  await click(m, "提交点菜心愿");
  await click(h, "加入订单");
  assert.equal(await h.getByLabel("菜名").first().inputValue(), "牛肉");
  await fill(h, "单价", "79.91");
  await click(h, "＋ 新增明细");
  await fill(h, "菜名", "啤酒", 1);
  await fill(h, "单价", "19", 1);
  await h.getByLabel("分类").nth(1).selectOption("酒水");
  await fill(h, "订位人数", "1");
  assert(await h.getByText("保存订单并核票").isDisabled());
  await fill(h, "订位人数", "2");
  await h.reload();
  await h.locator(".draft-banner").waitFor();
  assert.equal(await h.getByLabel("单价").nth(1).inputValue(), "19");
  await click(h, "保存订单并核票");
  const setTotal = async (amount) => {
    await h.getByRole("button", { name: "校准票面总额" }).click();
    await h.keyboard.type(amount);
    await click(h, "应用票面总额");
  };
  await setTotal("99");
  await h.getByText(/少了 ¥0.09/).waitFor();
  assert.equal(await h.getByText("确认小票并分账").count(), 0);
  await setTotal("98.91");
  await click(h, "确认小票并分账");
  await click(h, "切换为按份分配");
  await h
    .getByRole("button", { name: /减少 1 份/ })
    .first()
    .click();
  await h.getByText(/先分完「/).waitFor();
  assert.equal(await h.getByText("下一步：分摊优惠").count(), 0);
  await h
    .getByRole("button", { name: /增加 1 份/ })
    .first()
    .click();
  await h.getByText("下一步：分摊优惠").waitFor();
  await click(h, "返回核票");
  await click(h, "确认小票并分账");
  await click(h, "切换为按人均分");
  await click(h, "按人核对");
  await h.locator(".plate button").nth(1).click();
  assert.match(await h.locator(".personal").innerText(), /不喝酒/);
  await shot(h, "split");
  await click(h, "按菜分配");
  await click(h, "下一步：分摊优惠");
  await click(h, "高级费用");
  await fill(h, "优惠（元）", "110");
  assert(await h.getByText("应用并试算").isDisabled());
  await fill(h, "优惠（元）", "10");
  await fill(h, "每人餐位费", "2");
  await h.getByLabel("商家抹零").selectOption({ label: "抹去角和分" });
  await click(h, "应用并试算");
  await checkAmounts(h, ".dark h1", ["¥92.00"]);
  await h.locator(".cards details summary").first().click();
  assert.match(await h.locator(".dark").innerText(), /92.00/);
  await reviewBill(h);
  await click(h, "发布账单");
  await m.getByText("个人凭证", { exact: false }).waitFor();
  await shot(m, "bill");
  assert(!(await m.locator("body").innerText()).includes("啤酒"));
  await click(m, "对明细有异议");
  await m.getByLabel("消费明细").selectOption("0");
  await fill(m, "异议说明", "请再核对金额");
  await click(m, "提交异议");
  await shot(m, "correction");
  await click(m, "提交并查看修正");
  await h.locator(".badge").filter({ hasText: "有异议" }).click();
  await fill(h, "处理说明", "已核对小票");
  await click(h, "回复并关闭异议");
  await m.getByText(/标记已转账/).click();
  await shot(m, "transfer");
  await click(m, "确认标记已付");
  await m.getByText(/等待确认到账/).waitFor();
  await h.reload();
  await h.locator(".badge").first().click();
  await fill(h, "本次收款金额", "1000");
  assert(await h.getByText("确认到账").isDisabled());
  await fill(h, "本次收款金额", "10");
  await click(h, "确认到账");
  await h.locator("dialog").waitFor({ state: "hidden" });
  await h.locator(".badge").first().click();
  assert.equal(await h.getByLabel("本次收款金额").inputValue(), "44.46");
  await h.keyboard.press("Escape");
  await click(h, "核对收款");
  await click(h, "已收齐，全部标记已付");
  await click(h, "结清并归档");
  await h.getByRole("button", { name: "确认归档" }).click();
  await fill(m, "用餐感受", "好吃");
  const rated = m.waitForResponse((r) => r.url().endsWith("/review"));
  await click(m, "保存评价");
  await rated;
  await h.reload();
  await h.getByText(/好吃/).waitFor();
  await shot(h, "summary");
  await h.context().storageState({ path: "test-results/session.json" });
  fs.writeFileSync("test-results/url.txt", h.url());
  console.log("PASS", h.url());
} catch (e) {
  console.log(
    (await h.locator("body").innerText()).slice(-450),
    (await m.locator("body").innerText()).slice(-230),
  );
  throw e;
} finally {
  await browser.close();
}
