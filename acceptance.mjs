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
