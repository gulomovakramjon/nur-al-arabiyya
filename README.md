# نُورُ الْعَرَبِيَّة (Nur al-Arabiyya) — Arab alifbosi va Tajvid platformasi

A modular, mobile-first Arabic learning & teaching platform built from `arab-alifbosi-qollanma.html` with:

- **Manhaj-inspired onboarding & sticker system** (gamified progress board with dark/light theme toggle)
- **Fixed Sukun pronunciation**: uses verified Qur'an Word-by-Word (`qurancdn.com/wbw/`) Qari recordings instead of broken tatweel/sukun TTS fragments
- **Complete curriculum**:
  - 28 Arabic letters with positional forms, makhraj, harakat, and audio
  - 14 Muallim As-Soniy Tajwid rules (lessons 35–59)
  - 6 Kalimahs + Iymon (lessons 61–68)
  - Special «Айн» (ع) lesson
- **Interactive games**: Sukunli so'zlar (Qori), Harakatlar, Qoidalar testi, Quloq bilan toping
- **Teacher Dashboard (`Ustoz`)**: track enrolled students, manage invite code, and assign homework
- **Supabase backend ready**: complete schema + Row Level Security in `supabase/schema.sql`

## Quick Start (Local)

```bash
cd arabic-platform
python3 -m http.server 8000
```
Open `http://localhost:8000` in your browser.

## Connecting Supabase

1. Create a Supabase project and run `supabase/schema.sql` in the SQL Editor.
2. Add your Project URL and Anon Key to `js/config.js`.
3. The app automatically switches from local `localStorage` mode to cloud sync.
