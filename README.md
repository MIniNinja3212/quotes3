# Velox Intake Web App

A premium, mobile-first, multi-step intake form built with React + Vite.

## Tech
- React 18 + TypeScript
- Vite
- Zero external UI libs; handcrafted premium theme (clean whites, black, medical red)

## Run locally

1. Install dependencies
```
npm install
```

2. Start dev server
```
npm run dev
```

Then open the provided local URL in your browser.

## Structure
- `index.html` – Root HTML
- `src/main.tsx` – App mount
- `src/App.tsx` – Multi-step flow and state
- `src/styles.css` – Premium theme and responsive styles
 - `src/lib/supabaseClient.ts` – Supabase client wrapper

## White-label readiness
- Minimal, framework-agnostic styling via CSS variables for easy theming.
- Brand area in `App.tsx` (`.brand` section) can be swapped dynamically later.
- Data model is typed (`Intake`), ready to map to any backend.

## Supabase integration

This app can save every submission (including selections, totals, brochures list, and full payload) to Supabase.

### 1) Install dependency

```
npm install @supabase/supabase-js
```

### 2) Environment variables (Vite)

Create a `.env` file in the project root with the following keys:

```
VITE_SUPABASE_URL=your-project-url
VITE_SUPABASE_ANON_KEY=your-anon-key
# Optional: customize target table name; defaults to "submissions"
VITE_SUPABASE_TABLE=submissions

# Existing optional endpoints if you use them
# VITE_EMAIL_ENDPOINT=https://your-vercel-function-url/api/send-quote
# VITE_UPLOAD_ENDPOINT=https://your-company-endpoint
```

Note: `.env` files are ignored by git as configured in `.gitignore`.

### 3) Database table

Create a table to store submissions. Recommended structure:

```
-- Table: public.submissions
create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  reference text,
  email text,
  payload jsonb not null
);

-- For text search/filtering by reference/email
create index if not exists submissions_reference_idx on public.submissions (reference);
create index if not exists submissions_email_idx on public.submissions (email);
```

If you prefer the Dashboard, add columns `reference (text)`, `email (text)`, and `payload (json)`; keep `created_at` with default `now()`.

### 4) Where data is saved

- The Supabase client is created in `src/lib/supabaseClient.ts`.
- `src/App.tsx` calls `saveToSupabase()` to insert one row with:
  - `reference` and `email` as top-level columns.
  - `payload` containing full details: person, contact prefs, selection, brochures, summary, gap cover price, total, timestamp, and reason (manual/email/upload).

### 5) Trigger points

- Manual save via the "Save to Supabase" button on the final summary step.
- Automatic save after a successful "Email Client" action.
- Automatic save after a successful "Send to Company" action (if `VITE_UPLOAD_ENDPOINT` is configured).
