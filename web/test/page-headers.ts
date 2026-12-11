import { readFileSync } from "node:fs";

// How Cloudflare reads public/_headers, for the unit tests that check what it sets.

const headersFile = new URL("../public/_headers", import.meta.url);

/** The headers `public/_headers` sets for one exact path, as Cloudflare reads the file. */
export function headersFor(path: string): Record<string, string> {
  const lines = readFileSync(headersFile, "utf8").split("\n");
  const headers: Record<string, string> = {};
  let inBlock = false;
  for (const line of lines) {
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      inBlock = line.trim() === path;
      continue;
    }
    if (!inBlock) continue;
    const colon = line.indexOf(":");
    headers[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
  }
  return headers;
}
