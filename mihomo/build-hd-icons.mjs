// Generate a local-use override without publishing third-party artwork.
import { readFile, writeFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const base = "https://s3-new.macosicons.com/macosicons/parse/";
const sources = [
  "Safari_jSdMBl5Jaq-609e7951b1.icns",
  "Launchpad_Rocket_Nb2vTlVwd1-7baabb7798.icns",
  "Shortcuts_macOS_Golden_Gate_EFcuOlq7SI-d29c3da7b6.icns",
  "Adguard_xB2xGTVhUv-28bbba9386.icns",
  "Maps_oSRZz1fudH-0a43a9d9ec.icns",
  "Chat_GPT_xmkam6quTC_icns-36c5648eb5.icns",
  "Claude_GipZf507TC-47050c1b39.icns",
  "Emby_Nrpwn09bSv-bb368cbdd2.icns",
  "YouTube_VnDNflASuV-42633a6bf5.icns",
  "twitch_xd9T50I0Bi-ea3370a41b.icns",
  "Spotify_KqWJyVq6fL-691b2ed453.icns",
  "Telegram_dQqA49CHzl-a8d8bfcb83.icns",
  "Discord__Golden_Gate__qUOgzDgMRD-54d6a9731d.icns",
  "Meta_Remote_Desktop_jx8TR2FFRy_icns-ed5e3a6d21.icns",
  "X_P2QIHEpuxi-fa496b3bce.icns",
  "TikTok_OQEz88mQL1-785de56d6d.icns",
  "Steam_GItfab6TvC-1a2cdf877b.icns",
  "Xbox_hozifntill-c03a48a8b0.icns",
  "GitHub_gHBECGBp5d-d981701425.icns",
  "Google_5ShHbQvlee-8a2b765fc3.icns",
  "Microsoft_Copilot_V2_DUuZJwbMPq_icns-1841fe0e89.icns",
  "Apple_E84tiuEORn_icns-49527c6dbb.icns",
  "PayPal_viXaYuAhQk-2efa80fb22.icns",
  "Binance_WFSG58iXcc_icns-d3a70d11fc.icns",
];

const pngSignature = Buffer.from("89504e470d0a1a0a", "hex");
function extractPng(icns) {
  if (icns.length < 8 || icns.toString("ascii", 0, 4) !== "icns" ||
      icns.readUInt32BE(4) !== icns.length) {
    throw new Error("Invalid ICNS header");
  }
  for (let offset = 8; offset + 8 <= icns.length;) {
    const size = icns.readUInt32BE(offset + 4);
    if (size < 8 || offset + size > icns.length) throw new Error("Invalid ICNS entry");
    const png = icns.subarray(offset + 8, offset + size);
    if (png.length >= 33 && png.subarray(0, 8).equals(pngSignature) &&
        png.toString("ascii", 12, 16) === "IHDR" &&
        png.readUInt32BE(16) === 1024 && png.readUInt32BE(20) === 1024) {
      return png;
    }
    offset += size;
  }
  throw new Error("No native 1024×1024 PNG layer found");
}

const iconId = (filename) => filename.match(/_([A-Za-z0-9]{10})(?:_lowResPng|_icns)?-[0-9a-f]{10}\.(?:png|icns)$/)?.[1];
const byId = new Map(sources.map((filename) => [iconId(filename), filename]));
const input = new URL("./Override.js", import.meta.url);
const output = new URL("./Override.hd.local.js", import.meta.url);
const script = await readFile(input, "utf8");
const marker = "const KOSUZU_MACOS_ICON_DATA = null;";
if (script.split(marker).length !== 2) throw new Error("Expected exactly one icon data marker");
const previews = runInNewContext(
  `${script}\n[...Object.values(KOSUZU_GROUP_ICONS), ...KOSUZU_SERVICES.map(([, icon]) => icon)];`,
  {},
  { filename: "Override.js", timeout: 3000 },
);
const entries = [...new Set(previews)].map((preview) => {
  const original = byId.get(iconId(preview));
  if (!original) throw new Error(`Missing ICNS source for ${preview}`);
  return [preview, original];
});
if (entries.length !== sources.length) throw new Error("ICNS sources do not match the selected icons");

const iconData = Object.create(null);
for (let i = 0; i < entries.length; i += 4) {
  const results = await Promise.all(entries.slice(i, i + 4).map(async ([preview, original]) => {
    try {
      const response = await fetch(base + original, { signal: AbortSignal.timeout(25000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const png = extractPng(Buffer.from(await response.arrayBuffer()));
      return [preview, `data:image/png;base64,${png.toString("base64")}`];
    } catch (error) {
      throw new Error(`Could not extract ${original}: ${error.message}`, { cause: error });
    }
  }));
  for (const [preview, data] of results) iconData[preview] = data;
}

const localOverride = script.replace(marker, `const KOSUZU_MACOS_ICON_DATA = ${JSON.stringify(iconData, null, 2)};`);
await writeFile(output, localOverride, { flag: process.argv.includes("--force") ? "w" : "wx" });
console.log(`Override.hd.local.js: ${entries.length} native 1024×1024 PNG icons (local use only)`);
