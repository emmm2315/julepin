import { request } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
const ctx = await request.newContext({
  storageState: "test-results/session.json",
});
const url = fs
  .readFileSync("test-results/url.txt", "utf8")
  .replace("/host/", "/api/v1/events/");
const e = await (await ctx.get(url)).json();
assert.equal(e.Stage, "归档");
assert.equal(e.Members.length, 2);
assert.equal(e.Members[1].Review, "好吃");
assert.equal(e.Bills.at(-1).Shares[1][1], 0);
assert.equal(
  (
    await ctx.post(url + "/paid", {
      data: { Revision: e.Revision, Text: "现金" },
    })
  ).status(),
  422,
);
const outside = await request.newContext();
assert.equal((await outside.get(url)).status(), 403);
console.log(
  "Archived event, payment lock and isolated sessions verified",
  e.ID,
  e.Bills.at(-1).Due,
);
await ctx.dispose();
await outside.dispose();
