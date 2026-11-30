# Destination Asset Guide (`public/assets/` & `public/audio/vo/`)

Ananta automatically detects and loads art assets placed in `public/assets/<destination>/` and optional voice-over audio in `public/audio/vo/`.

When assets are not yet supplied, Ananta renders a clearly flagged temporary silhouette (`TEMPORARY ASSET`) and runs silently with subtitles.

---

## 1. Dhruva Destination — `public/assets/dhruva/`

The same folder powers **both** the distant landmark emerging from the ocean mist (`destinationLandmarks.ts`) and the interactive story scene (`DepthScene.tsx`).

You can supply **either** the 3D mesh (`island.glb`), **or** the 2.5D layered files (`scene.png` + optional `depth.png`, `figure.png`, `fg-mist.png`), **or both**.

| Filename | Format | Recommended Size | Purpose | Required? |
| --- | --- | --- | --- | --- |
| `island.glb` | Binary glTF 2.0 (`.glb`) | Under **4 MB**, < 50k triangles, embedded WebP/PNG textures (max 2048px) | Static 3D sanctuary/forest shore mesh rendered in the ocean and inside `DepthScene` with subtle idle motion. | Optional (if omitted, falls back to 2.5D or temporary silhouette) |
| `scene.png` | PNG (sRGB) | **1920 × 1080** (16:9) or **2048 × 1152** | Painted/illustrated background environment (Madhuvana night forest / Yamuna bank in deep indigo with warm lamp contrast). | Optional (primary 2.5D layer) |
| `depth.png` | Grayscale PNG (8-bit) | Exact same dimensions as `scene.png` (e.g. **1920 × 1080**) | Displacement map for 2.5D parallax: **white = closest to camera**, **black = farthest background**. | Optional (enhances `scene.png` with 3D depth) |
| `figure.png` | Transparent PNG (RGBA) | **1024 × 1340** (trimmed portrait with clean alpha) | Illustrated cutout of young Dhruva placed in front of `scene.png` with subtle breathing motion and forward movement in Beat 1. | Optional |
| `fg-mist.png` | Transparent PNG (RGBA) | **1920 × 1080** | Soft translucent night mist / foliage vignette layered in front of the figure; clears dynamically in Beat 2 as the visitor moves the lantern. | Optional |

### How to Produce & Cut Each File

1. **`scene.png` (2.5D painted backdrop)**
   - Paint or generate at `1920 × 1080` in deep indigo night tones (`#061124` – `#142642`) with restrained warm lamp-lit highlights (`#e6b87a`) so it matches the ocean's palette.
   - Keep the central foreground clear so `figure.png` sits naturally on the path/bank.
2. **`depth.png` (grayscale depth map)**
   - Generate from `scene.png` using Depth Anything V2, MiDaS, or manual radial/layered gradients in Photoshop/Procreate.
   - Apply a slight Gaussian blur (6–12px) so displaced vertices stay smooth without jagged spikes.
   - Verify convention: closer foreground objects = lighter gray/white; distant sky/trees = dark gray/black.
3. **`figure.png` (transparent character cutout)**
   - Paint on a transparent background (no ground shadow baked as a hard rectangle).
   - Match the ambient lighting (cool indigo rim light from the sky + subtle warm highlight on one side).
   - Export as PNG-24 with alpha, keeping feet near the bottom edge (leave ~5% bottom padding).
4. **`fg-mist.png` (foreground mist veil)**
   - Soft airbrushed indigo-teal clouds (`rgba(150, 185, 205, 0.45)`) fading to 0% alpha around the edges.
5. **`island.glb` (optional 3D landmark mesh)**
   - Export from Blender as **glTF Binary (`.glb`)** with `+Y Up`, transforms applied, origin near the waterline (`Y = 0`), and textures packed inside the `.glb`.

---

## 2. Optional Voice-Over Audio — `public/audio/vo/`

If present, these MP3 files play automatically (one at a time, cancelled cleanly on beat switch or scene exit) when audio is unlocked and narration is enabled. If missing, the experience runs silently with the single-line subtitles.

| Filename | Beat |
| --- | --- |
| `public/audio/vo/dhruva-1-court.mp3` | Beat 1 — The Court |
| `public/audio/vo/dhruva-2-madhuvana.mp3` | Beat 2 — Madhuvana |
| `public/audio/vo/dhruva-3-narada.mp3` | Beat 3 — Narada |
| `public/audio/vo/dhruva-4-tapasya.mp3` | Beat 4 — Tapasya |
| `public/audio/vo/dhruva-5-polestar.mp3` | Beat 5 — The Pole Star |

Recommended format: **MP3**, 128–192 kbps, 44.1 kHz, normalized to `-16 LUFS`, trimmed cleanly with ~0.2s head/tail silence.
