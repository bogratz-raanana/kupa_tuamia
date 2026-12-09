<!-- local-first:start -->
## שיטת עבודה: מקומי קודם, ייצור פעם אחת

- אל תפרוס ואל תשנה שום דבר מרוחק (Vercel, Supabase remote, דומיינים, משתני סביבה בענן), ואל תבקש מפתחות או סודות — עד שאני אומר במפורש "עוברים לייצור". hook ב-`.claude/hooks/block-deploy.mjs` אוכף את זה; אל תנסה לעקוף אותו.
- עבוד מקומית: `npm run dev`, `supabase start`, `AUTH_MODE=mock` (או `real` מול Supabase המקומי לבדיקת התחברות).
- רעיון או גרסה חדשה שעולים באמצע → לחניה ב-`SPEC.md`, לא ישר לקוד, אלא אם ביקשתי.
- כל שירות חיצוני מאחורי מתאם (mock/real לפי משתנה סביבה).
- כל צורך ייצורי → שורה ב-`DEPLOY.md` מיד. כל משתנה סביבה חדש → `env.ts` + `.env.example` + `.env.local` + `DEPLOY.md`.
- שינויי סכמה רק דרך `supabase migration new`, ובדיקה ב-`supabase db reset`.
- אחרי כל סבב משמעותי: `npm run build`.
- mock auth חייב לזרוק שגיאה בענן (`VERCEL`/`VERCEL_ENV` מוגדרים), ומקומית במצב ייצור רק עם `ALLOW_LOCAL_PROD_MOCK=1`.
- לפני מעבר לייצור: `npm run verify -- --db` חייב לעבור.
- עדכן סטטוס פיצ'רים ב-`SPEC.md`.
<!-- local-first:end -->
