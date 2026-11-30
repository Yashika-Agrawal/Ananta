# Scriptural Verse Verification Checklist

All existing Sanskrit verses, citations, and translations in the repository are currently marked `verified: false` (and shown in the UI without precise citation numbers until verified).

Please review each entry below against **Gita Press** or **Vedabase** (or another authoritative edition), update the verse/citation/translation if needed, add `sourceUrl`, and set `verified: true`.

---

## 1. `src/data/dhruvaExperience.ts`

| Beat / Scene | Line | Current Citation (unverified) | Status |
| --- | --- | --- | --- |
| `scene-1-court` (Beat 1: The Court) | `88`–`90` | `Srimad Bhagavatam 4.8.10–14` / inline `(SB 4.8.10)` | `verified: false` |
| `scene-2-forest` (Beat 2: Madhuvana) | `146`–`148` | `Srimad Bhagavatam 4.8.42` / inline `(SB 4.8.42)` | `verified: false` |
| `scene-3-narada` (Beat 3: Narada) | `186`–`188` | `Srimad Bhagavatam 4.8.54` | `verified: false` |
| `scene-4-tapasya` (Beat 4: Tapasya) | `234`–`236` | `Srimad Bhagavatam 4.8.71–80` / inline `(SB 4.8.80)` | `verified: false` |
| `scene-5-darshan` (Beat 5: The Pole Star) | `281`–`283` | `Srimad Bhagavatam 4.9.1–26` / inline `(SB 4.9.1)` | `verified: false` |

*(Also review the `retelling`, `other-scripture` Vishnu Purana variant, and `commentary` entries in `sourceLayers` inside [dhruvaExperience.ts](file:///Users/yashikaagrawal/Development/Ananta/src/data/dhruvaExperience.ts), which are marked `needsReview: true`.)*

## 2. `src/data/stories.ts`

| Story ID | Line | Current Citation (unverified) | Status |
| --- | --- | --- | --- |
| `dhruva-maharaj` (SB) | `16`–`19` | `Srimad Bhagavatam`, Canto 4, Chapters 8 to 12 (`SB 4.8.1 – 4.12.54`) | `verified: false` |
| `dhruva-maharaj` (VP) | `21`–`26` | `Vishnu Purana`, Book 1, Chapters 11–12 | `verified: false` |
| `narada-muni-origin` | `51`–`56` | `Srimad Bhagavatam`, Canto 1, Chapters 5 and 6 (`SB 1.5.23 – 1.6.38`) | `verified: false` |
| `markandeya-pralaya` | `80`–`86` | `Srimad Bhagavatam`, Canto 12, Chapters 8 to 10 (`SB 12.8.1 – 12.10.45`) | `verified: false` |

## 3. Legacy / Unmounted Components (left untouched in Phase 1)

| File | Line | Current Citation (unverified) | Notes |
| --- | --- | --- | --- |
| `src/components/home/FeaturedWisdom.tsx` | `23`–`43` | `Hari-bhakti-sudhodaya 7.28` | Not mounted in Phase 1 ocean world; verify if reused later. |
| `src/components/cinematic/CinematicCosmicOpening.tsx` | `251`–`256` | `Rigveda Samhita, Mandala 10, Sukta 129, Verse 1` | Not mounted in Phase 1 ocean world; verify if reused later. |
