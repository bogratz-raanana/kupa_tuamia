-- קופת טועמיה: סכמה ופונקציות API.
--
-- הדפדפן לא ניגש לטבלאות ישירות. כל הגישה עוברת דרך פונקציות kupa_* (SECURITY DEFINER),
-- שהן בדיוק ה-API של LocalBackend ב-src/index.html ושל src/Code.gs:
--   getBootstrap, checkPin, saveSettings, openEvent, updateEvent, applyOps,
--   getEventState, getReport, getEntryStatus
--
-- ערבים וכניסות נשמרים כ-jsonb בדיוק כפי שהאפליקציה שולחת אותם, כדי ששדה חדש באפליקציה
-- לא ידרוש migration. עמודות שצריך לסנן לפיהן (סטטוס, תאריך, ערב) נשלפות מה-jsonb.
-- בלי שמות ובלי טלפונים: הרשומות אנונימיות.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- טבלאות

-- שורה אחת בלבד. קוד המנהל נשמר כ-hash בעמודה נפרדת ולא נשלח לדפדפן.
create table public.kupa_settings (
  id smallint primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 50000),
  manager_pin_hash text,
  updated_at timestamptz not null default now()
);
insert into public.kupa_settings (id) values (1);

create table public.kupa_events (
  id text primary key check (length(id) between 1 and 64),
  data jsonb not null
    check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 20000),
  status text generated always as (data->>'status') stored not null
    check (status in ('open', 'closed')),
  date text generated always as (data->>'date') stored not null
    check (date ~ '^\d{4}-\d{2}-\d{2}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- לכל היותר ערב פתוח אחד
create unique index kupa_events_one_open on public.kupa_events ((true)) where status = 'open';
create index kupa_events_date_idx on public.kupa_events (date);

create table public.kupa_entries (
  id text primary key check (length(id) between 1 and 64),
  event_id text not null check (length(event_id) between 1 and 64),
  data jsonb not null
    check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index kupa_entries_event_idx on public.kupa_entries (event_id, created_at);

-- אין גישה ישירה לטבלאות מהדפדפן: RLS בלי מדיניות, ובלי הרשאות לתפקידים הציבוריים
alter table public.kupa_settings enable row level security;
alter table public.kupa_events enable row level security;
alter table public.kupa_entries enable row level security;
revoke all on table public.kupa_settings, public.kupa_events, public.kupa_entries
  from public, anon, authenticated;

-- ---------------------------------------------------------------- עזר פנימי

create function public.kupa_assert_pin_(p_pin text)
returns void
language plpgsql stable security definer set search_path = ''
as $$
declare
  h text;
begin
  select manager_pin_hash into h from public.kupa_settings where id = 1;
  if h is not null and (p_pin is null or extensions.crypt(p_pin, h) <> h) then
    raise exception 'קוד מנהל שגוי';
  end if;
end;
$$;
revoke execute on function public.kupa_assert_pin_(text) from public, anon, authenticated;

-- ---------------------------------------------------------------- API

-- הגדרות (בלי קוד המנהל, רק hasPin) והערב הפתוח, אם יש
create function public.kupa_get_bootstrap()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'settings',
      (case when coalesce(s.data->>'yeshivot', '') = ''
            then s.data - 'yeshivot'   -- ריק: הדפדפן ישתמש ברשימת ברירת המחדל
            else s.data end)
      - 'managerPin' - 'hasPin'
      || jsonb_build_object('hasPin', s.manager_pin_hash is not null),
    'event', (select e.data from public.kupa_events e where e.status = 'open' limit 1)
  )
  from public.kupa_settings s
  where s.id = 1;
$$;

create function public.kupa_check_pin(p_pin text)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public.kupa_assert_pin_(p_pin);
  return true;
end;
$$;

create function public.kupa_save_settings(p_pin text, p_settings jsonb)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  new_pin text;
begin
  perform public.kupa_assert_pin_(p_pin);
  if jsonb_typeof(p_settings) is distinct from 'object' then
    raise exception 'הגדרות לא תקינות';
  end if;
  new_pin := nullif(btrim(coalesce(p_settings->>'managerPin', '')), '');
  update public.kupa_settings
     set data = p_settings - 'managerPin' - 'hasPin',
         manager_pin_hash = case when new_pin is null then null
                                 else extensions.crypt(new_pin, extensions.gen_salt('bf')) end,
         updated_at = now()
   where id = 1;
  return true;
end;
$$;

create function public.kupa_open_event(p_pin text, p_event jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  ev jsonb;
begin
  perform public.kupa_assert_pin_(p_pin);
  if jsonb_typeof(p_event) is distinct from 'object'
     or coalesce(p_event->>'id', '') = '' or length(p_event->>'id') > 64 then
    raise exception 'ערב לא תקין';
  end if;
  if coalesce(p_event->>'date', '') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'חסר תאריך לערב';
  end if;
  if exists (select 1 from public.kupa_events where status = 'open') then
    raise exception 'כבר יש ערב פתוח';
  end if;
  ev := p_event || '{"status":"open"}'::jsonb;
  begin
    insert into public.kupa_events (id, data) values (ev->>'id', ev);
  exception when unique_violation then
    raise exception 'כבר יש ערב פתוח';
  end;
  return ev;
end;
$$;

-- עדכון שדות בערב (עלויות, סגירה). עדכון רדוד, כמו Object.assign בדפדפן.
create function public.kupa_update_event(p_pin text, p_id text, p_patch jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  ev jsonb;
begin
  perform public.kupa_assert_pin_(p_pin);
  if jsonb_typeof(p_patch) is distinct from 'object' then
    raise exception 'עדכון לא תקין';
  end if;
  begin
    update public.kupa_events
       set data = data || (p_patch - 'id'), updated_at = now()
     where id = p_id
    returning data into ev;
  exception when unique_violation then
    raise exception 'כבר יש ערב פתוח';
  end;
  if ev is null then
    raise exception 'הערב לא נמצא';
  end if;
  return ev;
end;
$$;

-- אצווה של פעולות מהתור של מכשיר: {t:'add', e:{...}} או {t:'patch', id, p:{...}}.
-- בטוח להריץ שוב: הוספה של id קיים מדולגת. פעולה פגומה מדולגת ולא מפילה את כל האצווה,
-- כדי שמכשיר לא ייתקע עם תור שלעולם לא מסתנכרן.
create function public.kupa_apply_ops(p_ops jsonb)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  op jsonb;
  e jsonb;
  p jsonb;
begin
  if jsonb_typeof(p_ops) is distinct from 'array' then
    raise exception 'בקשה לא תקינה';
  end if;
  if jsonb_array_length(p_ops) > 2000 then
    raise exception 'יותר מדי פעולות בבקשה אחת';
  end if;
  for op in select value from jsonb_array_elements(p_ops) loop
    if op->>'t' = 'add' then
      e := op->'e';
      continue when jsonb_typeof(e) is distinct from 'object'
        or coalesce(e->>'id', '') = '' or length(e->>'id') > 64
        or coalesce(e->>'eventId', '') = '' or length(e->>'eventId') > 64
        or octet_length(e::text) > 4000;
      insert into public.kupa_entries (id, event_id, data)
      values (e->>'id', e->>'eventId', e)
      on conflict (id) do nothing;
    elsif op->>'t' = 'patch' then
      p := op->'p';
      continue when jsonb_typeof(p) is distinct from 'object' or coalesce(op->>'id', '') = '';
      p := p - 'id' - 'eventId';
      update public.kupa_entries
         set data = data || p, updated_at = now()
       where id = op->>'id'
         and octet_length((data || p)::text) <= 4000;
    end if;
  end loop;
  return true;
end;
$$;

create function public.kupa_get_event_state(p_id text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'event', (select e.data from public.kupa_events e where e.id = p_id),
    'entries', coalesce(
      (select jsonb_agg(x.data order by x.created_at, x.id)
         from public.kupa_entries x where x.event_id = p_id),
      '[]'::jsonb)
  );
$$;

create function public.kupa_get_report(p_pin text, p_from text, p_to text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  r jsonb;
begin
  perform public.kupa_assert_pin_(p_pin);
  with evs as (
    select id, data from public.kupa_events where date >= p_from and date <= p_to
  )
  select jsonb_build_object(
    'events', coalesce((select jsonb_agg(evs.data order by evs.data->>'date') from evs), '[]'::jsonb),
    'entries', coalesce(
      (select jsonb_agg(x.data order by x.created_at, x.id)
         from public.kupa_entries x where x.event_id in (select id from evs)),
      '[]'::jsonb)
  ) into r;
  return r;
end;
$$;

-- מה שהטלפון של מגיע חדש צריך כדי לדעת אם התשלום שלו נקלט. רק השדות האלה.
create function public.kupa_get_entry_status(p_id text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', x.id,
    'eventId', x.event_id,
    'code', x.data->'code',
    'payMethod', x.data->'payMethod',
    'voided', coalesce(x.data->'voided', 'false'::jsonb)
  )
  from public.kupa_entries x
  where x.id = p_id;
$$;

-- ---------------------------------------------------------------- הרשאות

revoke execute on function
  public.kupa_get_bootstrap(),
  public.kupa_check_pin(text),
  public.kupa_save_settings(text, jsonb),
  public.kupa_open_event(text, jsonb),
  public.kupa_update_event(text, text, jsonb),
  public.kupa_apply_ops(jsonb),
  public.kupa_get_event_state(text),
  public.kupa_get_report(text, text, text),
  public.kupa_get_entry_status(text)
from public;

grant execute on function
  public.kupa_get_bootstrap(),
  public.kupa_check_pin(text),
  public.kupa_save_settings(text, jsonb),
  public.kupa_open_event(text, jsonb),
  public.kupa_update_event(text, text, jsonb),
  public.kupa_apply_ops(jsonb),
  public.kupa_get_event_state(text),
  public.kupa_get_report(text, text, text),
  public.kupa_get_entry_status(text)
to anon, authenticated;
