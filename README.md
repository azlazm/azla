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
