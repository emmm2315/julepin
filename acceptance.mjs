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
  await shot(second, "a01-info-conflict");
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
  await p.locator(".options summary").click();
  return +p.url().split("/").at(-1);
}

for (const kind of ["一次填入", "逐键输入"])
  test("A02 " + kind + "后跨步及刷新仍阻止无效优惠发布", async (t) => {
    const p = await page(t);
    const id = await sampleFees(p);
    const discount = p.getByLabel("优惠（元）").first();
    if (kind === "一次填入") await discount.fill("20.999");
    else {
      await discount.fill("");
      await discount.pressSequentially("20.999", { delay: 25 });
    }
    await click(p, "确认并生成结算账单");
    assert.equal(await p.locator("dialog[open]").count(), 0);
    await click(p, "返回调整分账");
    await p.getByText(/费用中有未修正的金额/).waitFor();
    await click(p, "下一步：分摊优惠");
    assert.equal(await discount.inputValue(), "20.999");
    await p.reload();
    await click(p, "返回修正费用");
    assert.equal(await discount.inputValue(), "20.999");
    await click(p, "确认并生成结算账单");
    await p.locator(".options[open] input:focus").waitFor();
    assert.equal(await p.locator("dialog[open]").count(), 0);
    assert.equal((await read(p, id)).Bills, null);
    await shot(p, kind === "一次填入" ? "a02-paste" : "a02-typing");
    await discount.fill("20.99");
    await click(p, "确认并生成结算账单");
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
  await p.getByLabel("优惠（元）").first().fill("40.000");
  await p.getByLabel("附加费（元，均摊）").fill("");
  await click(p, "返回调整分账");
  await click(p, "保存草稿");
  await p.getByText(/2 处待修正/).waitFor();
  assert.equal((await read(p, id)).Revision, before.Revision);
  await click(p, "恢复优惠为 ¥40.00");
  await p.getByText(/1 处待修正/).waitFor();
  assert.equal(await p.getByLabel("附加费（元，均摊）").inputValue(), "");
  await click(p, "恢复附加费为 ¥0.00");
  const v = await save(p, "保存草稿", "draft");
  assert.equal(v.Draft.Discount, 4000);
  assert.equal(v.Draft.Fee, 0);
});
