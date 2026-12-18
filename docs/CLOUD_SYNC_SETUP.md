# Настройка облачной синхронизации SvenskaDuo (Supabase)

Приложение **SvenskaDuo** работает по принципу **offline-first**: локальная база `IndexedDB` (Dexie) всегда остаётся источником истины, а облако **Supabase** синхронизирует снимок прогресса между Android APK и десктопным браузером без потери офлайн-прогресса.

> Если переменные окружения `VITE_SUPABASE_URL` и `VITE_SUPABASE_ANON_KEY` не заданы, приложение автоматически работает в безопасном автономном режиме («Cloud sync not configured») без сетевых запросов и ошибок.

---

## Шаг 1. Создайте проект в Supabase

1. Перейдите в [Supabase Dashboard](https://supabase.com/dashboard) и создайте новый проект (выберите ближайший регион, например `eu-north-1` / Stockholm или Frankfurt).
2. После создания проекта откройте **Project Settings → API** (или **Data API / API Keys**) и скопируйте:
   - **Project URL** (`https://<project-ref>.supabase.co`)
   - **anon / publishable public key** (публичный ключ клиента; **никогда** не используйте `service_role` или secret key в клиентском приложении!).

---

## Шаг 2. Примените схему базы данных (`supabase/schema.sql`)

1. В Supabase Dashboard откройте **SQL Editor → New query**.
2. Скопируйте всё содержимое файла [`supabase/schema.sql`](../supabase/schema.sql) и нажмите **Run**.
3. Скрипт создаст:
   - таблицу `public.user_sync_state` (`user_id`, `snapshot`, `client_exported_at`, `updated_at`);
   - триггер автоматического обновления `updated_at`;
   - строгие политики **Row Level Security (RLS)** (`(select auth.uid()) = user_id`), чтобы каждый пользователь видел и изменял только свой снимок прогресса.

---

## Шаг 3. Настройте Email Auth для Android WebView

Для бесшовного входа прямо внутри Android APK (Capacitor WebView) без переходов по ссылкам подтверждения в системный браузер:

1. Откройте **Authentication → Providers → Email**.
2. Убедитесь, что **Enable Email provider** включён.
3. Отключите **Confirm email** (переведите в `OFF`), чтобы сразу после регистрации (`Sign Up`) выдавалась активная сессия.
   - *Если вы оставляете Confirm email включённым:* после нажатия **Sign Up** приложение покажет уведомление о необходимости подтвердить почту по ссылке из письма, и только после подтверждения можно будет войти через **Sign In**.

---

## Шаг 4. Локальная разработка (`.env.local`)

1. Скопируйте шаблон `.env.example` в `.env.local` (файл `.env.local` уже добавлен в `.gitignore` и не попадёт в Git):
   ```bash
   cp .env.example .env.local
   ```
2. Заполните ключи в `.env.local`:
   ```env
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-or-publishable-key
   ```
3. Перезапустите `npm run dev` или соберите бандл `npm run build`. В разделе **Profile → Cloud Sync** появится форма входа по Email и паролю.

---

## Шаг 5. Настройка GitHub Actions для сборки Android APK

Чтобы релизные/тестовые APK из workflow `.github/workflows/build-android-apk.yml` также умели синхронизироваться с вашим проектом Supabase:

1. Откройте репозиторий на GitHub → **Settings → Secrets and variables → Actions**.
2. Добавьте два **Repository secrets**:
   - `VITE_SUPABASE_URL` — ваш Project URL;
   - `VITE_SUPABASE_ANON_KEY` — ваш публичный `anon` / `publishable` ключ.
3. Если секреты ещё не заданы, workflow всё равно соберёт APK без ошибок (в безопасном автономном режиме без облачного синка).
