# Interfaculty Quiz Arena

An integrated web application for physical university interfaculty quiz competitions, combining an organiser console (`/admin`), participant laptop portal (`/play`), and high-contrast auditorium display (`/projector`).

## Environment Variables Setup

This application connects to an existing Supabase project using the public browser client. **Only** the project URL and public anon key are required.

1. Copy `.env.example` to `.env` in the project root:

   ```bash
   cp .env.example .env
   ```

2. Open your Supabase Dashboard and go to **Project Settings -> API**.
3. Set the two variables in `.env`:

   ```env
   VITE_SUPABASE_URL="https://your-project-ref.supabase.co"
   VITE_SUPABASE_ANON_KEY="your-public-anon-key"
   ```

4. Restart the Vite development server (`npm run dev`) so the updated environment variables are loaded.

If either variable is missing or invalid, the app displays an on-screen configuration guide instead of failing silently.

## Routes

- `/login` — Organiser sign-in (checks Supabase Auth + membership in the `admins` table)
- `/admin/*` — Protected organiser console (`Dashboard`, `Competitions`, `Faculties`, `Participants`, `Questions`, `Rounds`, `Live Control`, `Projector Preview`)
- `/projector` — Protected full-screen high-contrast auditorium display (organiser only)
- `/play` — Participant laptop portal

## Development

```bash
npm install
npm run dev
```
