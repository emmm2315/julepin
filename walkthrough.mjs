import { checkAmounts, launchBrowser, reviewBill } from "./test-browser.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
fs.mkdirSync("test-results", { recursive: true });
const browser = await launchBrowser();
try {
  const h = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  h.on("pageerror", (e) => errors.push(e.message));
  h.setDefaultTimeout(6500);
  const click = (s) => h.getByText(s, { exact: true }).first().click();
  const snap = (n) =>
    h.screenshot({
      path: "test-results/demo-" + n + ".png",
      animations: "disabled",
    });
  await h.goto(
    "http://127.0.0.1:" + (process.env.JULEPIN_TEST_PORT || "18681") + "/host",
  );
  await click("载入五人示例");
  await h.locator("svg.connector").waitFor();
  await snap("ticket");
  await click("手改");
  await h.getByRole("button", { name: "减 1 元" }).click();
  await h.getByRole("button", { name: "减 1 元" }).click();
  await click("完成");
  await click("确认小票并分账");
  await h.locator(".dish").filter({ hasText: "精酿啤酒" }).click();
  await h.locator(".toast").waitFor({ state: "hidden" });
  await snap("allocation");
  const beef = h.locator(".dish").filter({ hasText: "雪花肥牛" });
  await beef.click();
  const card = h.locator('.player[data-drop-member="4"]');
  const amount = '.player[data-drop-member="4"] strong.orange';
  await checkAmounts(h, amount, ["¥23.20"]);
  await card.dragTo(h.locator(".p08-dish-col"));
  await checkAmounts(h, amount, ["¥0.00"]);
  await beef.dragTo(card);
  await checkAmounts(h, amount, ["¥23.20"]);
  await beef.dragTo(card);
  await h.getByText(/小美已在「雪花肥牛」分摊中/).waitFor();
  assert.equal(await card.locator(".who").getAttribute("aria-pressed"), "true");
  await click("按人核对");
  await h.locator(".plate button").nth(4).click();
  await snap("person");
  await click("下一步：分摊优惠");
  await h.locator(".cards article").nth(4).waitFor();
  assert.equal(await h.locator(".tray").isVisible(), false);
  await snap("fees");
  await click("尾差与彩蛋");
  await click("保存并立即开奖");
  await h.locator(".seal").waitFor();
  await reviewBill(h);
  await click("继续微调");
  await click("尾差与彩蛋");
  await click("自动补齐");
  await reviewBill(h);
  await click("发布账单");
  await h.locator(".ledger").nth(4).waitFor();
  for (let j = 0; j < 2; j++) {
    await h.locator(".badge").nth(j).click();
    await click("确认到账");
    await h.locator("dialog").waitFor({ state: "hidden" });
  }
  await h.locator(".toast").waitFor({ state: "hidden" });
  await snap("settlement");
  await click("消息预览");
  await snap("reminder");
  await h.keyboard.press("Escape");
  await click("核对收款");
  await click("已收齐，全部标记已付");
  await click("结清并归档");
  await h.getByRole("button", { name: "确认归档" }).click();
  await h.getByText("聚餐回顾").waitFor();
  assert.deepEqual(errors, []);
  console.log("PASS walkthrough", h.url());
} finally {
  await browser.close();
}
