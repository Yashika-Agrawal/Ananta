You are working on "Ananta", my React 18 + Vite + TypeScript + Tailwind + Three.js + GSAP project. Read the whole repo first, especially App.tsx, components/cinematic/* (SagaraYatra, SagaraOceanScene, Scene3DEnvironment, CelestialSkiff, CosmicGateway), data/sagaraDestinations.ts, data/dhruvaExperience.ts, services/soundEngine.ts, and public/images.

VISION
Ananta should make a visitor feel they have entered another world, not browsed a website. They open it and find themselves on an infinite celestial ocean with a boat waiting for them. Distant glowing destinations appear: islands, temples, palaces, divine realms, mountains, ancient forests, celestial events. The visitor sails, discovers, approaches, docks, enters a story, then returns to the boat and continues. Inspiration is the feeling of exploration in immersive cinematic sites such as theramayanamovie.com. Use it as inspiration only; do not copy its layout, assets, copy or code.

It must feel: expansive, mysterious, alive, wondrous, and interactive. Not a meditation app, not a menu with 3D decoration. Conventional pages (nav bar, cards, section views) should become secondary or disappear.

IMPORTANT FRAMING
The cosmic ocean is a creative navigation metaphor. Never imply every scripture story literally happens there. Add a short, tasteful note about this in the UI (e.g. in a "About this journey" overlay).

CORE EXPERIENCE LOOP (build this first)

1. Open: black, sound of wind/water, one gesture to "Begin" (this also unlocks audio). A short cinematic: stars, the ocean emerges, the boat waits.
2. Sail: the visitor steers/drifts with pointer/touch/keys. Camera follows the boat with weight and parallax. Ocean, sky, fog, light and ambient sound react to movement and to where you are.
3. Discover: as the boat nears a destination, it emerges from fog with a glow; its name (Devanagari + English) and a one-to-two-line introduction appear diegetically (in-scene or as light overlay), not as a card.
4. Approach and dock: a deliberate, short cinematic transition to the shore/gate/temple, with the boat mooring.
5. Enter the story: a distinct environment scene (forest, court, lotus lake, pillar hall, etc.) with characters, narration, meaningful interactions and scriptural references.
6. Return: a clear, beautiful way back to the boat, which keeps its state (visited destinations glow differently, the ocean remembers).
   Every destination is data-driven and can have its own type and look. Do NOT make all destinations identical islands.

ARCHITECTURE

- One persistent WebGL canvas/world state machine (ocean <-> destination scenes) with smooth transitions, not React routes that unmount everything. Keep URLs for deep linking (/#/destination/dhruva-maharaj) and restore on refresh without replaying the intro (skip intro for returning visitors).
- Destination schema (extend data/sagaraDestinations.ts): id, title, devanagariTitle, type ('island'|'forest'|'temple'|'palace'|'divine-realm'|'mountain'|'celestial-event'|'lake'), position/anchor in the world, discoveryRadius, introLine, mood/lighting preset, ambient sound preset, sceneId, status ('locked'|'discoverable'|'visited'), related stories/characters.
- Scene registry: each story scene implements a common interface (mount, update, interactions, narration cues, dispose) so new stories are added without touching the ocean code.
- Character system with two tiers behind one interface:
  Tier A (now): layered painted/illustrated cutouts placed in 3D with depth, parallax, idle animation, glow and shadow so characters feel like inhabitants.
  Tier B (later): glTF models with idle/gesture animation clips (use GLTFLoader, DRACO/meshopt, KTX2). Characters declare modelUrl, posterLayers, idle, gestures, voice cues; if the glTF is missing, fall back to Tier A automatically.
  Characters to support: young Dhruva meditating, Narada Muni with veena, Prahlada, Hiranyakashipu in court, Narasimha emerging from the pillar, Gajendra in the lotus lake, Vishnu in divine form, Devas and Asuras in Samudra Manthan.
  They should eventually support: [PASTE THE REST OF YOUR LIST HERE - e.g. idle animation, gestures, dialogue, reacting to the visitor, etc.]
- Sound design: central audio engine with layers (ocean bed, wind, distant bells/conch, per-destination ambience, music stems that crossfade by location, sparse spatial one-shots). Everything starts after the user's Begin gesture, with a mute control. Narration is voice-over slots (/public/audio/vo/<id>.mp3) with subtitles; do NOT use browser SpeechSynthesis as default. If audio files are missing, run silently with subtitles. Do not invent audio URLs.
- Quality & performance: adaptive quality (detect GPU/mobile, lower DPR, fewer particles, simpler water), lazy-load each destination's assets with a tasteful loading moment, prefers-reduced-motion mode (slow, no camera shake, optional fixed-view fallback), keyboard control, and a static fallback if WebGL fails (keep WebGLErrorBoundary). Target 60fps on a mid laptop, 30fps on recent phones.

CONTENT RULES (strict)

- Never invent or "fix from memory" any Sanskrit verse, citation or translation. Add verified: boolean and sourceUrl? to verse data. Mark all existing verses verified: false, show unverified verses without precise citation numbers, and write VERIFY.md listing each verse (file, line) for me to check against Gita Press / Vedabase.
- Narration and dialogue must be marked as retelling, with the scriptural reference shown separately. Keep stories faithful to the sources; mark any new text needs-review.
- Do not generate or imitate copyrighted film/game assets or characters designs. Use original art direction.

ART DIRECTION
Pick one coherent, original look (e.g. painterly, luminous, deep indigo ocean with warm lamp-lit glows, distinct color/light identity per realm) and apply it consistently. Avoid generic gold-gradient text, sparkles icons and glassmorphism cards. UI is minimal and diegetic: a small compass/journal, a mute button, a "return to boat" affordance, a map of discovered places.

PHASES (stop after each, run npm run build, show a summary, and tell me what you left alone)
Phase 1 (by Dec 5): world state machine + persistent canvas, Begin gesture and audio unlock, boat sailing controls, improved ocean/sky/fog/light, discovery/approach/dock/return loop working with the existing Dhruva destination, data-driven destination schema, deep links, skip-intro for returning visitors.
Phase 2 (by Dec 10): scene registry + character system Tier A, rebuild the Dhruva story as a real environment scene (forest, Narada, tapasya, polestar) with narration cues, subtitles, meaningful interactions, scripture reference panel, then return to the boat.
Phase 3 (by Dec 16): add 2 more destinations of different types (e.g. a temple/pillar hall for Prahlada-Narasimha, a lotus lake for Gajendra) to prove the system, plus the full sound design layers and adaptive quality.
Phase 4 (by Dec 23): glTF Tier B pipeline with fallback, map/journal of discovered places, polish, accessibility pass, performance pass, README of how to add a destination, character and sound.

Cleanup alongside Phase 1: git rm -r --cached node_modules dist and tsconfig.tsbuildinfo (they are in .gitignore but tracked). Do not change anything outside the scope of the current phase. Ask me before any decision about scriptural content.
