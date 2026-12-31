import { request } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
const ctx = await request.newContext({
  storageState: "test-results/session.json",
});
const saved = new URL(fs.readFileSync("test-results/url.txt", "utf8"));
if (process.env.JULEPIN_TEST_PORT) saved.port = process.env.JULEPIN_TEST_PORT;
const endpoint = saved.origin + "/api/v1/events";
const url = endpoint + "/" + saved.pathname.split("/").at(-1);
const e = await (await ctx.get(url)).json();
assert.equal(e.Stage, "归档");
assert.equal(e.Members.length, 2);
assert.equal(e.Members[1].Review, "好吃");
assert.equal(e.Bills.at(-1).Shares[1][1], 0);
// A late retry after a restart must find the current event, not create one
// or roll its archived state back to the original invitation.
const original = JSON.parse(
  fs.readFileSync("test-results/creation.json", "utf8"),
);
const retry = await ctx.post(endpoint, { data: original });
assert.equal(retry.status(), 200);
const replayed = await retry.json();
assert.deepEqual(replayed, e);
assert.equal((await (await ctx.get(endpoint)).json()).length, 1);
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
  "Archived event, idempotent creation, payment lock and isolated sessions verified",
  e.ID,
  e.Bills.at(-1).Due,
);
await ctx.dispose();
await outside.dispose();
