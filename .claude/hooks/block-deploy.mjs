#!/usr/bin/env node
// Claude Code PreToolUse hook: חוסם פריסה ושינויים מרוחקים עד שקיים הקובץ .release-mode
// יציאה עם קוד 2 = חסימה; ההודעה ב-stderr מוצגת ל-Claude.
import { existsSync } from "node:fs";
import { join } from "node:path";

let raw = "";
for await (const chunk of process.stdin) raw += chunk;
let input = {};
try { input = JSON.parse(raw); } catch { process.exit(0); }

const cwd = input.cwd || process.cwd();
if (existsSync(join(cwd, ".release-mode"))) process.exit(0);

const tool = input.tool_name || "";
const cmd = (input.tool_input && input.tool_input.command) || "";

const blockedShell = [
  /\bvercel\s+(deploy|--prod|promote|rollback|env|link|domains|alias)\b/,
  /\bvercel\s*$/, /\bvercel\s+--yes\b/,
  /\bsupabase\s+(link|db\s+push|functions\s+deploy|secrets\s+set)\b/,
  /\bnetlify\s+deploy\b/, /\bfirebase\s+deploy\b/,
  /\bgit\s+push\b.*\b(main|master|production)\b/,
];

const mcpReadOnly = /(^|__)(get|list|search|query|read|count|aggregate|filter)_/;
const isRemoteMcpWrite =
  /^mcp__(Vercel|Supabase)__/.test(tool) && !mcpReadOnly.test(tool.split("__").pop() + "_");

const blocked = (tool === "Bash" && blockedShell.some((r) => r.test(cmd))) || isRemoteMcpWrite;

if (blocked) {
  console.error(
    "חסום: הפרויקט עובד בשיטת 'מקומי קודם'. אין פריסה או שינוי מרוחק לפני שליו אומר במפורש 'עוברים לייצור'. " +
    "רשום את הצורך ב-DEPLOY.md והמשך לעבוד מקומית."
  );
  process.exit(2);
}
process.exit(0);
