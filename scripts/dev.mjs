#!/usr/bin/env node
// שרת פיתוח מקומי: מגיש את src/index.html עם הגדרות השרת מ-.env.local.
// הקובץ נקרא מחדש בכל בקשה, אז מספיק לרענן את הדפדפן אחרי שינוי.
//   npm run dev            → http://localhost:3000
//   npm start              → מגיש את dist/index.html כמו שהוא (אחרי npm run build)
//   PORT=4000 npm run dev  → פורט אחר
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { backendConfig, injectConfig, describe } from "./config.mjs";

const fromDist = process.argv.includes("--dist");
const port = Number(process.env.PORT) || 3000;

let cfg = null;
if (fromDist) {
  if (!existsSync("dist/index.html")) {
    console.error("אין dist/index.html. מריצים קודם npm run build.");
    process.exit(1);
  }
} else {
  try { cfg = backendConfig(); } catch (e) { console.error("✗ " + e.message); process.exit(1); }
}

const page = () =>
  fromDist ? readFileSync("dist/index.html", "utf8") : injectConfig(readFileSync("src/index.html", "utf8"), cfg);

createServer((req, res) => {
  const path = (req.url || "/").split("?")[0];
  if (path !== "/" && path !== "/index.html") {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("לא נמצא");
    return;
  }
  try {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(page());
  } catch (e) {
    res.writeHead(500, { "content-type": "text/plain; charset=utf-8" }).end(String(e.message || e));
  }
}).listen(port, () => {
  console.log(`קופת טועמיה: http://localhost:${port}`);
  console.log(fromDist ? "מגיש את dist/index.html" : `שרת: ${describe(cfg)}`);
  console.log(`עמדת רישום (אייפד): http://localhost:${port}/#kiosk`);
});
