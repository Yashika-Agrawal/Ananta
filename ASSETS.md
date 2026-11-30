# Destination Asset Guide (`public/assets/` & `public/audio/vo/`)

Ananta reads `public/assets/<destination>/layers.json` first as the source of truth.
When `layers.json` is present, the layered full-frame stack powers the docked story scene (`DepthScene.tsx`) and `cropped_sprite_for_ocean_view` (`island-far.png`) powers the distant ocean billboard (`destinationLandmarks.ts`). Legacy `scene.png` / `depth.png` / `figure.png` / `fg-mist.png` files are ignored when `layers.json` exists.

If `layers.json` and fallback assets are absent, Ananta renders a clearly flagged `TEMPORARY ASSET` silhouette.

---

## 1. Layered Format — `public/assets/dhruva/`

All `*-layer.png`, `plate.png`, and `fg-canopy.png` files are **full-frame** at the exact same pixel dimensions (`frameSize`, e.g. `2752 × 1536`) so they stack and align with zero manual offsets.

### `layers.json` Schema

```json
{
  "frameSize": [2752, 1536],
  "layers_back_to_front": [
    { "file": "plate.png", "suggestedDepth": 0.0 },
    { "file": "island-layer.png", "suggestedDepth": 0.15 },
    { "file": "figure-layer.png", "suggestedDepth": 0.82 },
    { "file": "fg-canopy.png", "suggestedDepth": 1.0 }
  ],
  "cropped_sprite_for_ocean_view": {
    "file": "island-far.png",
    "cropBoxIn2xPx": { "x": 379, "y": 403, "w": 1149, "h": 563 }
  },
  "star3D": {
    "normalized": [0.192, 0.138]
  }
}
```

### Files in `public/assets/dhruva/`

| Filename | Format & Size | Role |
| --- | --- | --- |
| `layers.json` | JSON | Source of truth declaring frame size, back-to-front layer stack, depths, ocean sprite, and 3D star coordinates. |
| `plate.png` | PNG (sRGB), `2752 × 1536` | Background sky & water plate (island, figure, and baked pole star removed). Depth `0.0`. |
| `island-layer.png` | Transparent PNG (RGBA), `2752 × 1536` | Distant misty island cutout aligned in full frame. Depth `0.15`. |
| `figure-layer.png` | Transparent PNG (RGBA), `2752 × 1536` | Seated figure of young Dhruva aligned in full frame; receives subtle idle breathing (`scaleY ±0.6%`). Depth `0.82`. |
| `fg-canopy.png` | Transparent PNG (RGBA), `2752 × 1536` | Foreground banyan tree, roots, bank, and diya with transparent sky holes. Depth `1.0`. |
| `island-far.png` | Transparent PNG (RGBA), `1149 × 563` | Cropped distant island sprite rendered as a fog-blended camera-facing billboard with bob, soft glow, and water reflection in the ocean view. |

### Parallax & Idle Life Details
- **Parallax:** Each layer shifts by `(suggestedDepth - 0.5) * k` driven by pointer/touch + gentle auto-sway, with `k ≈ 20px` at `1376px` wide. The entire stack is overscaled by ~`6%` so edges never show.
- **3D Pole Star:** Rendered as a real 3D faceted star + flare + halo at `star3D.normalized` (`[0.192, 0.138]`), becoming the fixed pivot of the revolving sky in Beat 5.
- **Diya & Atmosphere:** Flickering warm point light + flame glow placed over the diya on `fg-canopy.png`, drifting mist puffs and fireflies between layers, and pointer-reactive elliptical water ripples on `plate.png`.

---

## 2. Optional Voice-Over Audio — `public/audio/vo/`

If present, these MP3 files play automatically (one at a time, cancelled cleanly on beat change or scene exit) when audio is unlocked and narration is enabled. If missing, the scene runs silently with single-line subtitles.

| Filename | Beat |
| --- | --- |
| `public/audio/vo/dhruva-1-court.mp3` | Beat 1 — The Court |
| `public/audio/vo/dhruva-2-madhuvana.mp3` | Beat 2 — Madhuvana |
| `public/audio/vo/dhruva-3-narada.mp3` | Beat 3 — Narada |
| `public/audio/vo/dhruva-4-tapasya.mp3` | Beat 4 — Tapasya |
| `public/audio/vo/dhruva-5-polestar.mp3` | Beat 5 — The Pole Star |

Recommended format: **MP3**, 128–192 kbps, 44.1 kHz, normalized to `-16 LUFS`.
