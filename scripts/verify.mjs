#!/usr/bin/env node
// שער ההקפאה בפקודה אחת: npm run verify
// דגלים:  --db     גם supabase db reset (מוחק נתונים מקומיים ומריץ מחדש migrations + seed)
//         --quick  בלי חזרה גנרלית (build + start)
import { spawnSync, spawn } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, extname } from "node:path";

const args = new Set(process.argv.slice(2));
const results = [];
const add = (step, status, info = "") => results.push({ step, status, info });
const PASS = "✅ עבר", FAIL = "❌ נכשל", SKIP = "⏭ דולג";

const pkg = existsSync("package.json") ? JSON.parse(readFileSync("package.json", "utf8")) : {};
const scripts = pkg.scripts ?? {};
const env = { ...process.env, ALLOW_LOCAL_PROD_MOCK: "1" };

function run(cmd, opts = {}) {
  const r = spawnSync(cmd, { shell: true, stdio: "pipe", encoding: "utf8", env, ...opts });
  return { ok: r.status === 0, out: (r.stdout || "") + (r.stderr || "") };
}
const lastLines = (s, n = 4) => s.trim().split(/\r?\n/).slice(-n).join(" | ").slice(0, 300);
const has = (bin) => run(process.platform === "win32" ? `where ${bin}` : `command -v ${bin}`).ok;

// 1. משתני סביבה
if (existsSync("scripts/check-env.mjs")) {
  const r = run("node scripts/check-env.mjs");
  add("משתני סביבה מתועדים", r.ok ? PASS : FAIL, r.ok ? "" : lastLines(r.out));
} else add("משתני סביבה מתועדים", SKIP, "אין scripts/check-env.mjs");

// 2. סודות בקוד
{
  const SKIP_DIRS = new Set(["node_modules", ".git", ".next", "dist", "build", ".vercel", ".turbo", "coverage", ".temp"]);
  const EXT = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json", ".sql", ".py", ".toml", ".yml", ".yaml", ".html"]);
  const PATTERNS = [
    [/sk_(live|test)_[0-9a-zA-Z]{10,}/, "מפתח Stripe"],
    [/eyJ[\w-]{20,}\.[\w-]{20,}\.[\w-]{10,}/, "JWT (למשל מפתח Supabase)"],
    [/-----BEGIN (RSA |EC )?PRIVATE KEY-----/, "מפתח פרטי"],
    [/AIza[0-9A-Za-z_-]{35}/, "מפתח Google"],
    [/gh[pousr]_[A-Za-z0-9]{36}/, "טוקן GitHub"],
  ];
  const hits = [];
  (function walk(dir) {
    for (const name of readdirSync(dir)) {
      if (SKIP_DIRS.has(name) || name.startsWith(".env")) continue;
      const p = join(dir, name);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else if (EXT.has(extname(name)) && st.size < 1_000_000 && name !== "package-lock.json") {
        readFileSync(p, "utf8").split("\n").forEach((line, i) => {
          for (const [re, label] of PATTERNS) if (re.test(line)) hits.push(`${p}:${i + 1} (${label})`);
        });
      }
    }
  })(".");
  add("אין סודות בקוד", hits.length ? FAIL : PASS, hits.slice(0, 5).join(", ") + (hits.length > 5 ? ` ועוד ${hits.length - 5}` : ""));
}

// 3. lint + typecheck
for (const s of ["lint", "typecheck"]) {
  if (!scripts[s]) { add(s, SKIP, "אין סקריפט"); continue; }
  const r = run(`npm run ${s}`);
  add(s, r.ok ? PASS : FAIL, r.ok ? "" : lastLines(r.out));
}

// 4. migrations מאפס
if (!args.has("--db")) add("migrations מאפס (db reset)", SKIP, "הרץ עם --db (מוחק נתונים מקומיים)");
else if (!existsSync("supabase")) add("migrations מאפס (db reset)", SKIP, "אין תיקיית supabase");
else if (!has("supabase")) add("migrations מאפס (db reset)", SKIP, "Supabase CLI לא מותקן");
else {
  const r = run("supabase db reset");
  add("migrations מאפס (db reset)", r.ok ? PASS : FAIL, r.ok ? "" : lastLines(r.out));
}

// 5. build
let built = false;
if (!scripts.build) add("build", SKIP, "אין סקריפט build");
else {
  const r = run("npm run build");
  built = r.ok;
  add("build", r.ok ? PASS : FAIL, r.ok ? "" : lastLines(r.out, 6));
}

// 6. חזרה גנרלית: start במצב ייצור + בדיקת עשן
if (args.has("--quick")) add("חזרה גנרלית (start + עשן)", SKIP, "--quick");
else if (!built || !scripts.start) add("חזרה גנרלית (start + עשן)", SKIP, built ? "אין סקריפט start" : "ה-build לא עבר");
else {
  const PORT = "3100", BASE = `http://localhost:${PORT}`;
  const server = spawn("npm run start", { shell: true, env: { ...env, PORT }, stdio: "ignore", detached: process.platform !== "win32" });
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    try { const res = await fetch(BASE); up = res.status < 500; } catch {}
  }
  if (!up) add("חזרה גנרלית (start + עשן)", FAIL, "השרת לא עלה תוך 60 שניות או החזיר שגיאה 5xx");
  else {
    const pw = ["playwright.config.ts", "playwright.config.js", "playwright.config.mjs"].some(existsSync);
    if (pw) {
      const r = run("npx playwright test", { env: { ...env, BASE_URL: BASE } });
      add("חזרה גנרלית (start + עשן)", r.ok ? PASS : FAIL, r.ok ? "Playwright" : lastLines(r.out));
    } else add("חזרה גנרלית (start + עשן)", PASS, "הדף הראשי עלה (אין Playwright — רק בדיקה בסיסית)");
  }
  try { process.platform === "win32" ? spawnSync(`taskkill /pid ${server.pid} /T /F`, { shell: true }) : process.kill(-server.pid); } catch {}
}

// דוח
const failed = results.filter((r) => r.status === FAIL).length;
console.log("\nשער ההקפאה\n");
for (const r of results) console.log(`${r.status}  ${r.step}${r.info ? "  — " + r.info : ""}`);
console.log(failed ? `\n${failed} בדיקות נכשלו. מתקנים מקומית ומריצים שוב.` : "\nהכל עבר. אפשר לעבור לייצור.");
process.exit(failed ? 1 : 0);
