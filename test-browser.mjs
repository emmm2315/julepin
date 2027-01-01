import { chromium } from "playwright";

// Local Windows demonstrations use Edge. Linux CI installs the Chromium
// revision pinned by the project's Playwright lockfile.
export const launchBrowser = () =>
  chromium.launch(process.platform === "win32" ? { channel: "msedge" } : {});

// Keep the selected coupon even when a cheaper preset is available.
export async function reviewBill(p) {
  const button = (name) => p.getByRole("button", { name, exact: true });
  await button("确认并生成结算账单").click();
  const keep = button("仍按当前方案生成");
  const publish = button("发布账单");
  await keep.or(publish).waitFor();
  if (await keep.isVisible()) await keep.click();
  await publish.waitFor();
}

// Wait for the actual rendered values, including the animated cents.
export async function checkAmounts(p, selector, amounts) {
  await p.waitForFunction(
    ({ selector, amounts }) => {
      const cells = document.querySelectorAll(selector);
      return (
        cells.length === amounts.length &&
        amounts.every((expected, i) => cells[i].textContent.trim() === expected)
      );
    },
    { selector, amounts },
  );
}
