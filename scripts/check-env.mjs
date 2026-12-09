#!/usr/bin/env node
// בודק שכל משתנה ב-.env.example מתועד ב-DEPLOY.md,
// ומזהיר אם AUTH_MODE=mock מוגדר בקובץ סביבה של ייצור.
// שימוש: node scripts/check-env.mjs [--prod-env path/to/.env.production]

import { readFileSync, existsSync } from "node:fs";

function parseKeys(path) {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => l.split("=")[0].replace(/^export\s+/, "").trim());
}

let failed = false;
const exampleKeys = parseKeys(".env.example");
if (exampleKeys.length === 0) {
  console.error("✗ .env.example חסר או ריק");
  process.exit(1);
}

const deploy = existsSync("DEPLOY.md") ? readFileSync("DEPLOY.md", "utf8") : "";
if (!deploy) {
  console.error("✗ DEPLOY.md חסר");
  failed = true;
}

const undocumented = exampleKeys.filter((k) => !deploy.includes(k));
if (undocumented.length) {
  console.error("✗ משתנים שלא מתועדים ב-DEPLOY.md:\n  " + undocumented.join("\n  "));
  failed = true;
}

const localKeys = parseKeys(".env.local");
const missingLocal = exampleKeys.filter((k) => !localKeys.includes(k));
if (missingLocal.length) {
  console.warn("! משתנים שחסרים ב-.env.local:\n  " + missingLocal.join("\n  "));
}

const prodIdx = process.argv.indexOf("--prod-env");
if (prodIdx > -1) {
  const prodPath = process.argv[prodIdx + 1];
  const content = existsSync(prodPath) ? readFileSync(prodPath, "utf8") : "";
  if (/^\s*AUTH_MODE\s*=\s*mock/m.test(content)) {
    console.error("✗ AUTH_MODE=mock מוגדר בסביבת הייצור — אסור!");
    failed = true;
  }
}

console.log(failed ? "\nהבדיקה נכשלה." : `✓ כל ${exampleKeys.length} המשתנים מתועדים.`);
process.exit(failed ? 1 : 0);
