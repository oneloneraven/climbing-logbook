// Usage: docs/scripts.md.
import { readFileSync } from "node:fs";
import { headlessChrome } from "./lib/headless-chrome.mjs";

const DIR = "static/-";
const OUTPUTS = [
  { svg: "favicon.svg", png: "favicon-16.png", size: 16 },
  { svg: "favicon.svg", png: "favicon-32.png", size: 32 },
  { svg: "icon.svg", png: "icon-192.png", size: 192 },
  { svg: "icon.svg", png: "icon-512.png", size: 512 },
  { svg: "icon-maskable.svg", png: "icon-maskable-512.png", size: 512 },
  { svg: "icon.svg", png: "apple-touch-icon.png", size: 180 },
  { svg: "beta/icon.svg", png: "beta/icon-192.png", size: 192 },
  { svg: "beta/icon.svg", png: "beta/icon-512.png", size: 512 },
  { svg: "beta/icon.svg", png: "beta/apple-touch-icon.png", size: 180 },
  { svg: "beta/icon-maskable.svg", png: "beta/icon-maskable-512.png", size: 512 },
];

const browser = await headlessChrome();
try {
  for (const { svg, png, size } of OUTPUTS) {
    await browser.setViewport({ width: size, height: size, devicePixelRatio: 1 });
    const src = `data:image/svg+xml;base64,${readFileSync(`${DIR}/${svg}`).toString("base64")}`;
    const html = `<body style="margin:0"><img src="${src}" width="${size}" height="${size}" style="display:block"></body>`;
    await browser.url(`data:text/html,${encodeURIComponent(html)}`);
    await browser.execute(() => document.querySelector("img").decode());
    await browser.saveScreenshot(`${DIR}/${png}`);
    console.log(`${DIR}/${png}`);
  }
} finally {
  await browser.deleteSession();
}
