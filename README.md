# Verdant Wardian — Interactive 3D Glass Terrarium

**Verdant Wardian** is a real-time 3D WebGL botanical ecosystem housed inside a vintage hexagonal faceted brass Wardian case. Built with Three.js, React, TypeScript, and procedural Web Audio synthesis, every texture, plant, creature, and ambient sound is generated mathematically in real time with zero external asset dependencies.

---

## Features

- **Victorian Hexagonal Wardian Vessel**: Composite multi-part brass and aged walnut architecture featuring turned finials, corner mullions, a hinged ventilation roof pane, layered soil cutaway strata, and physically based glass panels with dynamic humidity condensation droplets.
- **Procedural Growing Temperate Flora**:
  - 420+ instanced velvet moss tufts with color and height variation.
  - Hierarchical unfurling fiddlehead ferns that smoothly uncoil from tight spirals into arched fronds swaying in the breeze.
  - Clustered bioluminescent woodland mushrooms (`LatheGeometry` caps, gills, and curved stipes) with rising glowing spore motes at dusk and night.
- **Autonomous Miniature Wildlife**:
  - **Iridescent Crystal Moths**: 3D steering aerialists with articulated flapping wings that perch on driftwood and mushroom caps.
  - **Spotted Ladybugs**: Surface-aligned crawlers navigating terrain slopes and seeking shelter during rain.
  - **Micro Tree Frogs**: Breathing amphibian models perched on river stones around a shallow woodland puddle, turning their heads toward moths and leaping in parabolic arcs.
- **Diurnal 24-Hour Lighting & Weather**: Smooth transitions across Dawn, Noon, Golden Hour, and Starlit Night, paired with Clear, Morning Mist, Rain Shower, and Storm weather modes (pooled rain streaks, puddle splash rings, drifting interior mist, and glass fogging).
- **Procedural Ambient Web Audio**: Zero-file synthesizer producing pink-noise rain patter, droplet pings, sweeping wind breeze, daytime birdsong motifs, nighttime cricket chirps, resonant crystal glass chimes on tap, and frog water plops.
- **Time-Lapse Growth & Capture Studio**: Scrub botanical maturity (`5%–100%`), play time-lapses at `1x / 10x / 50x` with synchronized sun arcs, switch between Free Orbit, customizable Time-Lapse Orbit, and Macro Creature Follow lenses, and export **PNG snapshots** or **60 FPS WebM time-lapse videos**.

---

## Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `H` | Collapse / expand control dock (Zen Mode) |
| `Space` | Play / pause botanical time-lapse growth |
| `M` | Mute / unmute ambient Web Audio soundscape |
| **Click Creature** | Smoothly engage macro camera tracking |
| **Click Glass** | Resonant crystal chime & gently stir nearby fauna |

---

## Local Setup & Run Instructions

### Prerequisites

- **Node.js** `v18+` (recommended `v20+`)
- **npm** `v9+`

### Installation & Development

```bash
# 1. Install dependencies
npm install

# 2. Start the local Vite development server on http://localhost:3000
npm run dev
```

### Production Build & Type Check

```bash
# Run TypeScript type checking
npm run lint

# Build production bundle into dist/
npm run build

# Preview production build locally
npm run preview
```

---

## Architecture Overview

- `src/engine/textures.ts` — Procedural HTML5 Canvas PBR textures (walnut grain, brushed brass, fertile soil, condensation droplets, mushroom caps, iridescent moth wings, ladybug elytra).
- `src/engine/terrain.ts` — Hexagonal terrain heightfield (`groundHeightAt`), drainage strata, woodland puddle ripples, river stones, and gnarled driftwood.
- `src/engine/vessel.ts` — Multi-part composite Victorian hexagonal Wardian case and dynamic condensation glass.
- `src/engine/flora.ts` — Instanced moss carpet, unfurling logarithmic fiddlehead ferns, bioluminescent mushrooms, and rising spores.
- `src/engine/fauna.ts` — Composite 3D moths, ladybugs, and micro frogs with steering, slope alignment, hopping physics, and Layer-1 raycast proxies.
- `src/engine/weatherLighting.ts` — Diurnal lighting rig, horizon-matched `FogExp2`, starfield dome, instanced rain streaks, and interior mist wisps.
- `src/engine/audio.ts` — Web Audio API procedural soundscape and interactive foley synthesizer.
- `src/engine/TerrariumEngine.ts` — 60 FPS Three.js lifecycle manager with `RoomEnvironment` PMREM reflections, exponential camera damping, Software-WebGL guard, and PNG/WebM capture.
- `src/components/ControlDock.tsx` — Collapsible bottom HUD dock with Atmosphere, Growth & Time-Lapse, Wildlife, and Camera & Capture controls.
