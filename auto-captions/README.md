# CaptionCraft — Free AI Auto Captions Studio

A 100% browser-powered **Auto Captions Generator & Video Burn-In Studio** designed for zero-backend hosting on **Netlify**.

## Features
- **100% Free AI Transcription (Groq Whisper Large v3 Turbo):** Extracts lightweight 16kHz mono audio in silence-aligned ~2.3-minute WAV chunks, so there is **no video length limit**.
- **8 Viral Style Presets:** *Hormozi Pop*, *TikTok Karaoke Box*, *Creator Impact (1-Word Punch)*, *Netflix Cinema*, *YouTube Clean Pill*, *Neon Cyber Glow*, *Podcast Studio*, and *Handwritten Vlog*.
- **Full Custom Styling:** Customize font family (9 Google Fonts), size, weight, case, colors, active word karaoke highlight/pill, outline thickness, drop shadow/glow, and backdrop box.
- **Drag-and-Drop Positioning:** Drag captions directly on the video preview (with magnetic center snap guides) or use X/Y sliders & quick screen zones.
- **Live Transcript & Timing Editor:** Edit words, nudge timestamps, split/merge captions, import `.srt` files, or dynamically change **Words per Line (1–10)** at any time without re-transcribing.
- **Hardware-Accelerated Browser Export:** Export HD `.mp4` videos with permanently burned-in captions (via WebCodecs + `mp4-muxer`) or download `.srt`, `.vtt`, and styled `.ass` subtitle files.

---

## Local Development

```bash
npm install --ignore-scripts
npm run dev
```

---

## Deploy to GitHub & Netlify (Zero Backend Needed)

1. Push this `auto-captions` folder to a GitHub repository.
2. On **Netlify**, click **Add new site → Import an existing project** and select your repository:
   - **Base directory:** `auto-captions` *(if your repo root is `Adnan-Collections`, or leave blank if this folder is the repo root)*
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
3. **Free Groq API Key (Two Ways):**
   - **Option A (Browser Settings):** Get a free API key in 30 seconds at https://console.groq.com/keys and paste it into the **Set Free API Key** modal in the app (saved privately in your browser's `localStorage`).
   - **Option B (Auto-Connect on Every Device):** In Netlify **Site configuration → Environment variables**, add `GROQ_API_KEY` with your free Groq key. The included Netlify Serverless Function (`netlify/functions/transcribe.mts`) will automatically connect your site everywhere without entering a key!

