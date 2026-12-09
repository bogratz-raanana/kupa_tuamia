// מתאם השרת של האפליקציה: מחליט לאן src/index.html מתחבר, לפי משתני סביבה.
//   KUPA_BACKEND=demo      → בלי שרת. הנתונים נשמרים בדפדפן (LocalBackend). רק מקומית.
//   KUPA_BACKEND=supabase  → SUPABASE_URL + SUPABASE_PUBLISHABLE_KEY (מקומי: npm run db:start).
// הערכים נקראים מ-process.env, ואם חסרים שם, מ-.env.local.
import { readFileSync, existsSync } from "node:fs";

function parseEnvFile(path) {
  if (!existsSync(path)) return {};
  const out = {};
  for (const raw of readFileSync(path, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const i = line.indexOf("=");
    const key = line.slice(0, i).replace(/^export\s+/, "").trim();
    let val = line.slice(i + 1).trim();
    if (/^(['"]).*\1$/.test(val)) val = val.slice(1, -1);
    out[key] = val;
  }
  return out;
}

export function loadEnv() {
  return { ...parseEnvFile(".env.local"), ...process.env };
}

const inCloud = () => !!(process.env.VERCEL || process.env.VERCEL_ENV);
const isLocalUrl = (u) => /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:|\/|$)/.test(u);

/**
 * מחזיר {url, key} לשרת Supabase, או null למצב הדגמה.
 * production=true עבור build: מצב הדגמה בענן אסור תמיד, ומקומית רק עם ALLOW_LOCAL_PROD_MOCK=1.
 */
export function backendConfig({ production = false } = {}) {
  const env = loadEnv();
  const backend = (env.KUPA_BACKEND || "demo").trim();
  if (!["demo", "supabase"].includes(backend)) {
    throw new Error(`KUPA_BACKEND לא מוכר: "${backend}". ערכים אפשריים: demo, supabase`);
  }
  if (backend === "demo") {
    if (inCloud()) throw new Error("KUPA_BACKEND=demo אסור בענן. הגדירו KUPA_BACKEND=supabase.");
    if (production && env.ALLOW_LOCAL_PROD_MOCK !== "1") {
      throw new Error("build במצב הדגמה (KUPA_BACKEND=demo) רק עם ALLOW_LOCAL_PROD_MOCK=1.");
    }
    return null;
  }
  const url = (env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = (env.SUPABASE_PUBLISHABLE_KEY || "").trim();
  if (!url || !key) throw new Error("KUPA_BACKEND=supabase דורש SUPABASE_URL ו-SUPABASE_PUBLISHABLE_KEY.");
  if (!/^https?:\/\//.test(url)) throw new Error(`SUPABASE_URL לא תקין: ${url}`);
  if (/^sb_secret_|service_role/.test(key)) {
    throw new Error("SUPABASE_PUBLISHABLE_KEY נראה כמו מפתח סודי. לדפדפן נותנים רק את המפתח הציבורי (publishable).");
  }
  if (inCloud() && isLocalUrl(url)) throw new Error("בענן SUPABASE_URL לא יכול להצביע על localhost.");
  return { url, key };
}

const MARK = /\/\*SB-CONFIG\*\/[\s\S]*?\/\*\/SB-CONFIG\*\//;

/** מחליף את הערך שבין הסימונים SB-CONFIG ב-src/index.html. */
export function injectConfig(html, cfg) {
  if (!MARK.test(html)) throw new Error("לא נמצא הסימון /*SB-CONFIG*/ ב-index.html");
  const val = JSON.stringify(cfg).replace(/</g, "\\u003c");
  return html.replace(MARK, () => `/*SB-CONFIG*/${val}/*/SB-CONFIG*/`);
}

export const describe = (cfg) => (cfg ? `Supabase (${cfg.url})` : "הדגמה (הנתונים נשמרים בדפדפן בלבד)");
