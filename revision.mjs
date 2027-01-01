import { launchBrowser, reviewBill } from "./test-browser.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
fs.mkdirSync("test-results", { recursive: true });
const browser = await launchBrowser();
try {
  const base = "http://127.0.0.1:" + (process.env.JULEPIN_TEST_PORT || "18681");
  const host = await browser.newPage({
    viewport: { width: 1366, height: 768 },
  });
  const guest = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
  });
  const sessions = [
    host.context(),
    await browser.newContext(),
    await browser.newContext(),
    guest.context(),
    await browser.newContext(),
  ];
  const users = ["林一", "小明", "小红", "阿杰", "小美"].map((Name, i) => ({
    Name,
    Drink: i === 1 || i === 3,
    Heat: "微辣",
    Avoid: [],
    Leave: i === 4 ? "2026-12-26T20:30" : "",
  }));
  let e;
  async function post(i, op, data = {}, expected = 200) {
    const path =
      op === "create" ? "" : op === "join" ? "/join" : "/" + e.ID + "/" + op;
    const r = await sessions[i].request.post(base + "/api/v1/events" + path, {
      data: {
        Revision: e?.Revision,
        Version: e?.Bills?.length || 0,
        Round: e?.Round,
        ...data,
      },
    });
    const v = await r.json();
    assert.equal(r.status(), expected, op + JSON.stringify(v.error));
    if (expected === 200 && op !== "preview")
      e =
        i === 0
          ? v
          : await (
              await sessions[0].request.get(base + "/api/v1/events/" + e.ID)
            ).json();
    return v;
  }
  await post(0, "create", {
    Title: "五人聚餐核账",
    Start: "2026-12-26T18:30",
    Zone: "大学城南门",
    Budget: 12000,
    Profile: users[0],
  });
  await post(1, "join", { Code: e.Code, Profile: users[0] }, 422);
  for (let i = 1; i < 5; i++)
    await post(i, "join", { Code: e.Code, Profile: users[i] });
  await post(1, "join", { Code: e.Code, Profile: users[1] });
  assert.equal(e.Members.length, 5);
  await post(0, "start", {
    Shops: [
      { Name: "火锅", Price: 9800 },
      { Name: "烤肉", Price: 8800 },
    ],
  });
  for (let i = 0; i < 5; i++) await post(i, "vote", { Value: 1 });
  await post(0, "lock");
  await post(0, "order", {
    Order: [{ Name: "锅底", At: e.Start, Amount: 6800, Qty: 1, Kind: "菜品" }],
    Reservation: { Guests: 5, Arrival: e.Start },
  });
  host.setDefaultTimeout(8000);
  guest.setDefaultTimeout(8000);
  host.on("dialog", (d) => d.accept());
  const click = async (s) => host.getByText(s, { exact: true }).first().click();
  await host.goto(base + "/host/" + e.ID);
  host.on("pageerror", (e) => console.error(e));
  const shot = async (n) =>
    host.screenshot({ path: "test-results/" + n + ".png", fullPage: false });
  await click("载入模拟识别小票");
  await click("替换明细");
  await click("放大查看");
  await shot("zoom");
  await click("返回核对");
  await host.getByText("先确认上方高亮金额").waitFor();
  assert.equal(await host.getByText("确认小票并分账").count(), 0);
  await click("按原票修正酒水为 ¥76");
  await click("拆瓶分配");
  await host.screenshot({ path: "test-results/receipt.png", fullPage: true });
  await click("确认小票并分账");
  await host.getByText(/先分完「精酿啤酒」/).click();
  await click("一键补齐");
  await shot("bottles");
  await click("3 : 1");
  await click("恢复默认（各 2 瓶）");
  await host.locator(".bottles button").first().click();
  await click("恢复默认（各 2 瓶）");
  await host.getByRole("button", { name: "林一也喝了" }).click();
  await click("确认也喝了");
  await host.locator('.player[data-drop-member="0"]').waitFor();
  await host
    .getByText(/撤销 1|撤销 [0-9]/)
    .first()
    .click();
  await click("规则说明");
  await click("我知道了");
  const saved = host.waitForResponse(
    (r) => r.url().endsWith("/draft") && r.request().method() === "POST",
  );
  await click("保存草稿");
  assert.equal((await saved).status(), 200);
  const read = async () =>
    (e = await (
      await sessions[0].request.get(base + "/api/v1/events/" + e.ID)
    ).json());
  await read();
  assert.deepEqual(e.Draft.Lines[3].Weights, [0, 2, 0, 2, 0]);
  let draft = structuredClone(e.Draft);
  draft.Lines[2].Weights = [1, 0, 1, 0, 1];
  draft.Lines[4].Weights = [1, 0, 1, 0, 1];
  draft.Lines[5].Weights = [1, 1, 1, 1, 0];
  draft.Minimum = 30000;
  draft.Discount = 4000;
  await post(0, "draft", { Draft: draft });
  await host.reload();
  await click("下一步：分摊优惠");
  await host.locator(".cards article").nth(4).waitFor();
  await host.getByRole("button", { name: "更换优惠" }).click();
  await shot("coupon");
  await click("一键选最优");
  await host
    .locator(".p09-coupon-under.is-revealed")
    .getByText("−¥45.36", { exact: true })
    .waitFor();
  await click("调单价");
  await shot("seat");
  await click("应用餐位费 ¥7.50");
  await click("调单价");
  await click("关闭餐位费");
  await host.getByRole("button", { name: "更换优惠" }).click();
  await host.getByRole("dialog").getByText("满 300 减 40").click();
  await click("尾差与彩蛋");
  await shot("egg");
  await click("自定义彩蛋");
  await host.getByLabel("自定义称号").fill("火锅之星");
  await click("保存并立即开奖");
  await host.locator(".seal").waitFor();
  await shot("lucky");
  await click("尾差与彩蛋");
  await click("自动补齐");
  await host.locator(".cards article").nth(4).waitFor();
  await host.locator(".wall").screenshot({ path: "test-results/wall.png" });
  await shot("fees");
  await reviewBill(host);
  await shot("publish");
  await click("发布账单");
  await host.getByText("结算与收款").waitFor();
  await click("正式");
  await click("消息预览");
  await shot("reminder");
  await click("模拟发送");
  await click("核对收款");
  await shot("batch");
  await click("再核对一下");
  await click("凭证");
  await shot("proof");
  await host.keyboard.press("Escape");
  await read();
  assert.deepEqual(
    e.Bills[0].Due.slice(1, 4).filter((_, i) => i !== 1),
    [7314, 7315],
  );
  await post(0, "paid", { Index: 1, Text: "微信" });
  await post(0, "paid", { Index: 3, Text: "现金" });
  await post(3, "dispute", { Index: 3, Text: "没有参与 · 未喝酒" });
  await post(0, "archive", {}, 422);
  draft.Lines[3].Weights = [0, 4, 0, 0, 0];
  const old = e.Revision;
  await post(0, "publish", { Draft: draft, Text: "按实际饮用者核对" });
  await post(
    0,
    "publish",
    { Revision: old, Draft: draft, Text: "重复发布" },
    409,
  );
  assert.equal(e.Bills.length, 2);
  assert.equal(e.Bills[1].Due[3], 3917);
  assert.equal(e.Bills[1].Due[1], 10712);
  await post(0, "resolve", { Index: 3, Text: "已将酒水转回实际消费成员" });
  await guest.goto(base + "/m/" + e.ID);
  await guest.getByText(/待退款/).waitFor();
  await guest.screenshot({ path: "test-results/refund.png", fullPage: true });
  await host.reload();
  await host.locator(".ledger .badge").nth(3).click();
  await host.getByText("确认已退").waitFor();
  await host.keyboard.press("Escape");
  await host.screenshot({
    path: "test-results/collection.png",
    fullPage: true,
  });
  await post(0, "paid", { Index: 3, Text: "现金", Payment: 3399 }, 422);
  for (let i = 0; i < 5; i++)
    await post(0, "paid", {
      Index: i,
      Text: "现金",
      Payment: Math.abs(e.Bills[1].Due[i] - e.Members[i].Paid),
    });
  await post(0, "archive");
  assert.equal(
    e.Members.reduce((s, m) => s + m.Paid, 0),
    33800,
  );
  console.log(
    "PASS five-person receipt, split, revision, refund and archive",
    e.ID,
  );
} finally {
  await browser.close();
}
