# AZLA

**Browser-based video conferencing platform**  
Built with Next.js + Supabase + LiveKit

[![Status](https://img.shields.io/badge/Status-Phase%205-blue)](https://github.com/azlazm/azla)
[![Next.js](https://img.shields.io/badge/Next.js-15-black)](https://nextjs.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Realtime-green)](https://supabase.com/)
[![LiveKit](https://img.shields.io/badge/LiveKit-Video-purple)](https://livekit.io/)

> Platform video conference modern berbasis browser.  
> Saat ini berada di **Phase 5** (Chat & Moderation).

🌐 [azlazm.my.id](https://azlazm.my.id)

---

## Features

AZLA dilengkapi dengan real-time video & audio menggunakan LiveKit, autentikasi via Google Sign-In dan Email, manajemen meeting beserta dashboard, chat dalam meeting beserta fitur moderasi, perlindungan bot menggunakan Cloudflare Turnstile, dukungan multi-bahasa (English & Indonesian), serta fitur lanjutan seperti polls, whiteboard, local recording, attendance, dan calendar (Phase 6).

---

## Quick Start

```bash
# Install dependencies
npm install

# Setup environment
cp .env.example .env.local
# Isi NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, LIVEKIT_*, dll

# Run development server
npm run dev
```
---

## Tech Stack
| Layer | Technology |
| --- | --- |
| Frontend | Next.js 15 (App Router) |
| Language | TypeScript (strict) |
| UI | Tailwind + shadcn/ui |
| Backend | Supabase (Auth + DB + RLS) |
| Video | LiveKit |
| Auth | Google OAuth + Email |
| Security | Cloudflare Turnstile |
| Testing | Vitest + Playwright |

---

## Project Structure

```bash
src/
├── app/           # Routes (App Router)
├── components/    # UI components (shadcn pattern)
└── lib/i18n/      # English & Indonesian dictionaries

supabase/          # Migrations & tests
e2e/               # End-to-end tests
docs/              # Documentation (including panduan.md)
```
---

## Development Progress

| Phase | Description | Status |
| --- | --- | --- |
| 1 | Foundation | ✅ Done |
| 2 | Authentication & Database | ✅ Done |
| 3 | Dashboard & Meeting Management | ✅ Done |
| 4 | Live Video & Audio | ✅ Deployed |
| 5 | Chat & Moderation | 🔄 In Progress |
| 6 | Advanced Features (Polls, Whiteboard...) | 📝 Written |
| 7 | Security & Performance | 📝 Written |
| 8 | Deployment | 📝 Written |

---

## Setup Notes

Supabase
Buat project di [supabase.com](https://supabase.com/)
Jalankan migration secara berurutan di SQL Editor:
```bash
0001_schema.sql
0002_avatars.sql
0003_meetings.sql
0004_chat.sql (untuk Phase 5)
0005_class_tools.sql
0006_security.sql
Set Site URL dan Redirect URL ke http://localhost:3000
```
---

## LiveKit

Buat project di [cloud.livekit.io](https://cloud.livekit.io/) lalu isi:
```bash
LIVEKIT_URL=
LIVEKIT_API_KEY=
LIVEKIT_API_SECRET=
```
---

## Scripts

```bash
npm run typecheck   # Type checking
npm run lint        # ESLint
npm test            # Unit tests
npm run build       # Production build
npm run test:e2e    # Playwright e2e
```
---

## License
Private project by [azlazm](https://github.com/azlazm)
```bash

### Cara ganti:
1. Buka https://github.com/azlazm/azla/blob/main/README.md
2. Klik ikon pensil (Edit this file)
3. Hapus semua teks lama
4. Paste yang di atas
5. Klik Commit changes

Setelah di-commit, kirim link lagi biar saya cek.
```
---




