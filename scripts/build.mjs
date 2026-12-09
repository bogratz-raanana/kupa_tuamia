#!/usr/bin/env node
// בונה את dist/index.html: src/index.html עם הגדרות השרת מהסביבה (KUPA_BACKEND וכו').
// בענן חובה KUPA_BACKEND=supabase. מקומית, build במצב הדגמה רק עם ALLOW_LOCAL_PROD_MOCK=1.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { backendConfig, injectConfig, describe } from "./config.mjs";

try {
  const cfg = backendConfig({ production: true });
  const html = injectConfig(readFileSync("src/index.html", "utf8"), cfg);
  mkdirSync("dist", { recursive: true });
  writeFileSync("dist/index.html", html);
  console.log(`✓ dist/index.html נבנה. שרת: ${describe(cfg)}`);
} catch (e) {
  console.error("✗ " + e.message);
  process.exit(1);
}
