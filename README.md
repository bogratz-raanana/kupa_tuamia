# קופת טועמיה

מערכת כניסה לערבי טועמיה: קופה לשני קופאים, עמדת רישום עצמאית לאייפד, סגירת קופה ודוחות. בלי שמות ובלי טלפונים.

## קבצים
- `src/index.html` — כל האפליקציה (קופה, אייפד, רישום מהטלפון, לוח חי, סגירה, דוחות, הגדרות), בקובץ אחד.
- `supabase/migrations/` — השרת: טבלאות ופונקציות `kupa_*` ב-Supabase.
- `scripts/dev.mjs`, `scripts/build.mjs` — מגישים או בונים את האפליקציה עם כתובת השרת מ-`.env.local` או מהסביבה (`scripts/config.mjs`).
- `scripts/test-db.mjs` — בדיקה של כל פונקציות השרת מול Supabase המקומי.
- `src/Code.gs` — צד שרת חלופי ל-Google Apps Script (ראו DEPLOY.md).
- `SPEC.md` — מה בנוי ומה נשאר לגרסאות הבאות.
- `DEPLOY.md` — מה צריך כדי לעלות לאוויר, פעם אחת בסוף.

## עבודה מקומית
צריך Node 20 ומעלה ו-Docker.

```bash
npm install
cp .env.example .env.local    # ולמלא לפי ההערות בקובץ
npm run db:start              # Supabase מקומי. בפעם הראשונה מוריד כמה דקות
npm run dev                   # http://localhost:3000
```

את המפתח הציבורי המקומי (`SUPABASE_PUBLISHABLE_KEY`) ואת הכתובת מקבלים מ-`npx supabase status`. ממשק לצפייה בנתונים: http://127.0.0.1:54323.

**מצב הדגמה, בלי Docker:** `KUPA_BACKEND=demo` ב-`.env.local`, או פשוט לפתוח את `src/index.html` בדפדפן. הנתונים נשמרים רק בדפדפן. כדי לראות סנכרון פותחים שתי לשוניות, באחת "קופה" ובשנייה "עמדת רישום". הן מתעדכנות כל 4 שניות.

## פקודות
| פקודה | מה היא עושה |
|---|---|
| `npm run dev` | מגיש את האפליקציה ב-localhost:3000 |
| `npm run build` | בונה את `dist/index.html` לפי משתני הסביבה |
| `npm start` | מגיש את `dist/index.html` אחרי build |
| `npm run db:start` / `db:stop` | מפעיל או עוצר את Supabase המקומי |
| `npm run db:reset` | בונה את המסד המקומי מחדש מה-migrations (מוחק נתונים מקומיים) |
| `npm run test:db` | בודק את כל פונקציות השרת מול המסד המקומי |
| `npm run verify -- --db` | שער לפני ייצור: משתני סביבה, סודות בקוד, migrations, build ובדיקת עשן |

שינוי בסכמה: `npx supabase migration new <שם>`, ואחר כך `npm run db:reset` ו-`npm run test:db`.
