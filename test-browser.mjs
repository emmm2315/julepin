import { chromium } from "playwright";

// Local Windows demonstrations use Edge. Linux CI installs the Chromium
// revision pinned by the project's Playwright lockfile.
export const launchBrowser = () =>
  chromium.launch(process.platform === "win32" ? { channel: "msedge" } : {});
