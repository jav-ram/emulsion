# Emulsion: design

Status: draft · Last updated: 2026-12-16

Emulsion simulates photographic film physically: light reaching layers of silver halide grains,
development, dyes, and scanning or printing. It aims to be as close to real stocks as possible.
It should also be configurable enough to recreate specific commercial stocks and to invent
stocks that never existed.

---

## 1. Goals and non-goals

### Goals

- **Physical realism.** Film behavior (tone curve, color crossover, grain, halation, sharpness)
  comes out of a physical model of the emulsion. Effects are not painted on separately.
- **Full configurability.** A film stock is a YAML file. It can have any number of layers, any
  spectral sensitivities, grain populations with random sizes and shapes, dyes, filters and base.
- **Calibration against real data.** Model parameters can be fitted to manufacturer datasheets:
  characteristic curves, spectral sensitivity, dye density, granularity, MTF.
- **One core, two front-ends.** A single Rust library runs both in the browser (WASM in a Web
  Worker) and as a native CLI.
- **Deterministic.** The same input, stock and seed always give the same image.

### Performance targets

| Target | Budget |
|---|---|
| 4K image (3840×2160, ≈8.3 MP), browser WASM worker, final quality | **< 2 min** |
| Same, native CLI | well under the browser time (native SIMD, all cores) |
| Interactive preview in the browser (screen-sized) | < 1 s per parameter change (goal) |
| Peak memory, 4K in the browser | < 1 GB |

Budget arithmetic: 120 s / 8.3 MP ≈ **14 µs per pixel on one thread**, or about
**60–110 µs per pixel with 4–8 threads**. That's generous. Only the grain stage is likely to
come close to it (see §8).

### Non-goals (for now)

- Video. Frame-by-frame processing may come later; nothing here rules it out.
- RAW decoding in the first milestones. Linear TIFF/PNG input comes first; RAW comes later.
- Modeling lens effects (vignetting, aberrations). They can be added later as a separate stage.

---

## 2. Physical background (short)

**Black and white.** The emulsion holds silver halide crystals (grains) in gelatin. A grain that
absorbs at least *k* photons (about 3–6) forms a latent image speck. The developer turns those
grains into opaque metallic silver. The fixer removes the grains that never formed a latent
image. Bright scene areas → many developed grains → high density. That's why the result is a
negative.

**Color negative.** The film has several stacked emulsion layers, each made sensitive to a band
of wavelengths. A typical order is blue on top, then a yellow filter, then green, then red, and
often each color has fast and slow sublayers. When a grain develops, the used-up developer reacts
with *couplers* in that layer and forms a **dye cloud** (yellow, magenta, cyan) around the grain.
Then the silver is bleached away. Colored *masking couplers* produce the orange base.

**Color reversal (slide).** A first black-and-white development uses up the exposed grains. The
remaining grains are then fogged and color-developed, so dye forms where there was **no** light.
The result is a positive.

**Consequences for the model:**

1. The S-shaped characteristic curve **emerges** from grain statistics: thresholds, the size
   distribution, and how coverage saturates. It is never specified directly.
2. Bigger grains have more area, catch more photons and are more sensitive, so fast film is
   grainy. Mixing grain sizes widens latitude.
3. Silver grains are opaque, so their coverage combines nonlinearly. Dyes follow Beer–Lambert,
   so **dye densities add**. This difference is used for optimization in §8.

---

## 3. Architecture

```
emulsion/
├── crates/
│   ├── emulsion-core/     # pure Rust: stock model, pipeline, grain models; no I/O
│   ├── emulsion-cli/      # native CLI: file I/O, rayon threading, ICC handling
│   └── emulsion-wasm/     # wasm-bindgen bindings, worker entry point
├── web/                   # browser UI (framework TBD), runs the core in a Web Worker
├── stocks/                # YAML stock definitions + curves/*.csv
├── schema/                # JSON Schema for the stock format (generated from Rust types)
└── docs/
```

- **`emulsion-core`** is the only place where the simulation lives. Every stage is a pure function
  over image planes, parameterized by a compiled stock (§11.4). This keeps stages testable, easy to
  thread, and portable to GPU compute shaders later (`wgpu`/WGSL) without redesign.
- **Browser:**
  - The core runs in a dedicated Web Worker.
  - Threads use `wasm-bindgen-rayon`, which needs `SharedArrayBuffer`. **The site must be served
    cross-origin isolated** (`Cross-Origin-Opener-Policy: same-origin`,
    `Cross-Origin-Embedder-Policy: require-corp`). This is a hosting requirement from day one.
  - Built with WASM SIMD128.
  - Images are decoded by the browser (`createImageBitmap` / `OffscreenCanvas`) and passed to the
    worker as linear float planes.
- **CLI:** the same core with rayon over native threads, plus native SIMD. It reads and writes
  16-bit TIFF, PNG and JPEG (RAW later), embeds ICC profiles in output, and supports batch
  processing.
- **GPU path (later):** a `wgpu` backend for the expensive stages (grain, blurs). The CPU path
  stays the reference implementation.

---

## 4. Pipeline overview

```
Input image (decoded, linearized, in a known RGB space)
  │
  ├─ Stage 1  Spectral projection     RGB → per-layer exposure, via a precomputed table
  ├─ Stage 2  Optics in the stack     scatter blur per layer, halation from the base
  ├─ Stage 3  Grain                   exposure → developed grains (pluggable model)
  ├─ Stage 4  Development             silver / dye densities, process type, interlayer effects
  └─ Stage 5  Output                  spectral transmittance → scan or print → output RGB
```

Data between stages are **planes**: one f32 (or f16 for storage) value per pixel for each
quantity. For example, Stage 1 produces one exposure plane per emulsion layer. **Full spectra
are never stored per pixel.** Spectral math happens while the stock is compiled (building
tables) and in Stage 5.

### Units

| Quantity | Unit |
|---|---|
| Lengths (thickness, grain radius, blur radii) | µm on the film |
| Wavelength | nm, sampled 380–730 nm |
| Exposure | relative exposure *H*; mapped to photons/µm² via the speed calibration (§7.3) |
| Density | optical density, log₁₀ |

The output resolution sets the **pixel footprint** on the film: the frame width in µm divided
by the image width in pixels. For example, 36 mm / 3840 px ≈ 9.4 µm per pixel. All grain and
blur sizes are in µm, so grain behaves correctly at any resolution and any film format.

---

## 5. Stage 0: input and color management

- Decode the image and convert it to **scene-linear** values in a known RGB space (sRGB/Rec.709
  primaries by default, Display P3 and others supported). Undo the transfer function.
- An exposure control (`exposure_ev`) scales scene-linear values before Stage 1. It acts like
  the camera's exposure.
- Middle gray (0.18 linear) at `exposure_ev = 0` maps to the stock's normal exposure (§7.3).
- RAW input (later) skips the display transfer function entirely and provides the best linear
  data. Out-of-gamut and very bright values are kept (no clipping) because film handles them
  gracefully, and that's one of the reasons to simulate it.

---

## 6. Stage 1: spectral projection

### 6.1 Spectral upsampling

To expose layers with arbitrary spectral sensitivities we need a spectrum for each RGB value.
We use **Jakob & Hanika (2019), "A Low-Dimensional Function Space for Efficient Spectral
Upsampling"**:

- Each RGB value maps to 3 coefficients of a sigmoid-of-quadratic spectrum
  `s(λ) = σ(c₀λ² + c₁λ + c₂)`, which is smooth, bounded in [0,1] and physically plausible.
- The coefficients come from a precomputed table indexed by (normalized chromaticity, the
  largest component). The table is built once per input color space.
- Brightness is separated out: `spectrum(rgb) = m · s_{rgb/m}(λ)`, where `m` is a scale factor
  derived from the largest component. Values above 1 (HDR, highlights) work naturally.

### 6.2 Projecting onto layers

What each emulsion layer *L* actually needs per pixel is one number:

```
H_L = ∫ spectrum(λ) · S_eff,L(λ) dλ
```

`S_eff,L` is the layer's **effective sensitivity**: its own sensitivity multiplied by the
transmittance of everything above it:

```
S_eff,L(λ) = S_L(λ) · Π_{i above L} T_i(λ)
```

Here `T_i` covers filter layers (e.g. the yellow filter), optional absorption by other
emulsion layers, and an optional front coating.

Because spectral upsampling is a fixed function of RGB, **H_L is a function of RGB alone.** So
at stock-compile time we build a **3D table: RGB chromaticity → (H₁ … H_N)** over all N
emulsion layers. Per pixel, Stage 1 is then:

1. Find the brightness scale `m` and the chromaticity.
2. One trilinear (or tetrahedral) lookup → N values.
3. Multiply by `m`.

**The per-pixel cost doesn't depend on spectral resolution.** Sampling at 1 nm or 10 nm only
changes how long the table takes to build. The table also has extra output channels for
halation (§7.2).

Table size: 33³ or 65³ entries × N channels × f32. For N = 7 and 65³ entries that's about
7.7 MB, which is acceptable. Tetrahedral interpolation keeps 33³ accurate enough; check with a
test against the exact spectral integral.

---

## 7. Stage 2: optics in the stack

### 7.1 Scattering (sharpness)

Light scatters off grains as it travels down through the emulsion. Deeper layers are blurrier.
Per layer, the exposure plane is blurred with a point-spread function (PSF) whose width builds
up with depth:

```
σ_L² = Σ_{i above L} (scatter_i · thickness_i)²  +  (scatter_L · thickness_L / 2)²
```

The real emulsion PSF has a sharp core and a long tail, so we model it as a **sum of 2–3
Gaussians** (core + tail weights from the stock). Each Gaussian is separable and implemented as
a **recursive (IIR) Gaussian** (Young–van Vliet or Deriche). **Cost per pixel is constant
regardless of radius**, which matters because radii in pixels grow when resolution goes up.

Blurring the projected exposure instead of the spectrum is exact as long as scattering is
wavelength-independent within a layer. That's a good approximation. Wavelength dependence
between layers is captured because each layer has its own parameters.

### 7.2 Halation

Light that passes through all the layers reaches the base. Part of it reflects back, comes up
far from where it entered (the base is about 100–130 µm thick), and re-exposes the layers from
below. The deepest layers get the most, which is why halation is red in color negative film.

```
H_halo,L = R_base · (1 − antihalation) · K_halo ⊛ ( ∫ spectrum(λ) · T_all(λ) · T_back→L(λ) · S_L(λ) dλ )
```

- The spectral part is again linear in the input spectrum, so it becomes **extra channels of
  the Stage 1 table**.
- `K_halo` is a wide ring/disk kernel. Its radius comes from base thickness and refractive
  index; its profile can be set in the stock.
- **Halation is smooth, so it's computed at reduced resolution** (e.g. ¼), blurred, and
  upsampled. That keeps the very large kernel cheap and avoids huge tile margins.
- Cinestill-style film (anti-halation layer removed) is `antihalation: 0`.

### 7.3 Speed calibration (exposure → photons)

Grains respond to photon counts, so relative exposure has to become photons/µm²:

```
φ(x) = κ · H(x)     [photons/µm²]
```

`κ` comes from the stock's nominal ISO speed. The compiler solves for the `κ` that puts the
simulated speed point where the ISO definition says it should be. For black and white, that's a
density of 0.1 above base + fog at `H_m`, with `S = 0.8 / H_m`. Advanced users can set `κ`
directly. Rating the film at a different ISO is just `exposure_ev`.

---

## 8. Stage 3: grain

This is the core of the simulation and the only stage expected to strain the budget.

### 8.1 The grain model interface

```rust
trait GrainModel {
    /// Developed-grain result for one layer, one tile.
    /// Input: photon fluence plane φ_L (+ tile coordinates, pixel footprint, seed).
    /// Output: a density plane for this layer (silver for B&W; dye "amount" for color).
    fn develop(&self, layer: &CompiledLayer, phi: &Plane, tile: &TileCtx, out: &mut Plane);
}
```

Each layer chooses its model. All models read the same grain parameters (populations, sizes,
shapes, thresholds, clustering), so switching models changes accuracy and speed, not the
stock's character.

| Model | Approach | Cost | Use |
|---|---|---|---|
| `physical` | Explicit procedural grains (Boolean model) | High | Crops/zooms where grains are visible; reference renders |
| `statistical` | Exact per-pixel moments + random draw | Low | Most full-frame output at 4K |
| `noise` | Procedural noise tuned to granularity | Lowest | Fast preview, artistic grain |
| `auto` (default) | Per layer: `physical` if grain size relative to pixel footprint is above a threshold, otherwise `statistical` | — | Default |

**Why `auto` matters.** At 4K on 35mm, the pixel footprint is about 9.4 µm and grains are about
0.2–2 µm. Each pixel covers **dozens to hundreds of grains per layer**, so single grains aren't
visible and their statistics are what shows. `physical` would spend most of its time where it
changes the result least. On a crop, or with large grains, `auto` switches to `physical`.

### 8.2 Shared grain physics

Per emulsion layer there are one or more **grain populations**. Each population *p* has:

- areal density `ρ_p` (grains/µm²);
- a size distribution (log-normal by default) over the equivalent radius `r`;
- a shape (`disk`, `ellipse`, `tabular` hexagonal plate, `cubic` (projected square),
  `octahedral`, `needle`, or `custom` polygon) with random aspect ratio and orientation;
- a photon threshold `k` (integer; mean + jitter), and quantum efficiency `η`;
- dye yield (for color), and opacity (B&W silver ≈ 1).

The projected area of a grain is `a(r, shape, aspect)`. The expected photon hits are
`μ = φ · a · η`, and the probability that the grain develops is

```
P_dev(μ, k) = P(Poisson(μ) ≥ k) = 1 − Σ_{j<k} e^{−μ} μ^j / j!
```

averaged over the threshold jitter. **Fog:** each grain also has a small probability
`p_fog` of developing without any light (base + fog density; raised by pushing).

### 8.3 `statistical` model

**Expected density.** Discretize each population's size distribution into Q quadrature
points `(r_q, w_q)` (Q ≈ 16). The density of developed grains per unit area, and their mean
area, at fluence φ are:

```
ρ_dev(φ)   = ρ · Σ_q w_q · P_dev(φ a_q η, k)
⟨a⟩_dev(φ) = Σ_q w_q a_q P_dev(·) / Σ_q w_q P_dev(·)
```

- **Silver (opaque, Boolean coverage):** fraction covered `c = 1 − exp(−ρ_dev ⟨a⟩_dev)`, density
  `D = −log₁₀(1 − c·opacity)`. For opacity = 1 this is Nutting's law:
  `D = ρ_dev⟨a⟩_dev / ln 10`, with saturation built in.
- **Dye (additive):** `D = yield · ρ_dev · ⟨a⟩_dev` (with coupler saturation, §9).

All of these are **1D functions of log φ**. They're precomputed per layer at compile time as
tables of mean and second moment over log φ. Per pixel, each layer costs a table lookup.

**Fluctuation.** Within a pixel of area `A` (µm²), the number of developed grains is Poisson
with mean `ρ_dev A`. For a compound Poisson sum, the density variance is

```
Var(D) ≈ ρ_dev ⟨a²⟩_dev / (A · ln²10)      (sparse limit; overlap correction for silver)
```

This matches **Selwyn's law** (`σ_D · √A` is constant at fixed density), so granularity scales
correctly with resolution and format. Per pixel:

- If the expected count is high (≳ 30), draw from a normal distribution with that mean and
  variance.
- Otherwise, draw the count and areas explicitly (compound Poisson).

**Spatial correlation.** Independent per-pixel draws would look like digital sensor noise. Real
grain correlates across pixels through **clustering** and dye clouds (§8.6).

### 8.4 `physical` model (Boolean, after Newson et al. 2017)

Based on **Newson, Delon, Galerne, "A Stochastic Film Grain Model for Resolution-Independent
Rendering" (2017)**, extended with shapes, thresholds, several populations and dye clouds.

- **Procedural grains, nothing stored.** The film plane is divided into cells of size `δ`
  (≈ largest grain radius). The grains in cell `(i, j)` come from
  `hash(seed, layer, population, i, j)`:
  - the count, ~Poisson(ρ δ²);
  - positions, uniform within the cell;
  - size, shape, orientation and threshold.
  Any region can be rendered, at any resolution, from any thread, with identical results.
- **Development per grain.** Look up the fluence at the grain's center (bilinear from the φ
  plane). Draw the photon count `Poisson(φ a η)` from the grain's hash and compare it to the
  grain's threshold. Add fog.
- **Silver (B&W): coverage by Monte Carlo.**
  - For each output pixel, take `N_mc` sample points from the pixel filter (Gaussian).
  - For each point, test the developed grains in neighbouring cells: is the point inside any
    grain? Shapes are tested with fast point-in-ellipse/polygon checks.
  - Transmittance = fraction of points not covered.
  - `N_mc` is configurable (e.g. 16 for preview, 64–256 for final).
- **Dye clouds (color): closed form, no Monte Carlo.**
  - Dye densities add, so a pixel's dye density is the sum over nearby developed grains of the
    cloud profile integrated over the pixel filter.
  - With Gaussian clouds and a Gaussian pixel filter, that integral is a Gaussian evaluated at
    the grain–pixel distance: **exact, with no sampling noise.**
  - Cost = number of developed grains near the pixel.

**Cost estimate (to verify by benchmark).**
- Silver: `N_mc × (grains per neighbourhood ≈ 10–50)` tests per layer per pixel.
- Dye at 4K full frame: hundreds of grain evaluations per pixel per layer, which over 6–7
  layers is near or above the budget.

That's exactly why `auto` exists. `physical` is meant for cases where grains are visible.

### 8.5 `noise` model

- Mean density comes from the same 1D tables as `statistical`.
- A zero-mean noise field is shaped to the stock's **Wiener (noise power) spectrum**: by default,
  white noise filtered with a Gaussian at the clustering radius.
- Amplitude: `σ_D(D)` from Selwyn's law, or from a datasheet RMS granularity curve if one is
  given.
- Noise comes from per-pixel hashes followed by IIR blurs: a few operations per pixel.

It looks the least physical at high zoom, but it's very fast and gives full artistic control
(the spectrum, the amplitude curve). Good for live preview.

### 8.6 Clustering

Grains clump together in real emulsions, and that clumping produces most of the visible grain
structure in scans. It's modeled as a **Cox process**: the local grain density is modulated by
a smooth random field

```
ρ_local(x) = ρ · exp(s·F(x) − s²/2)      F: zero-mean, unit-variance Gaussian field, correlation radius r_c
```

`s` = `clustering.strength`, `r_c` = `clustering.radius_um`. The `exp(... − s²/2)` form keeps
the mean density unchanged.

- `physical`: ρ_local controls the grain count per cell.
- `statistical`: ρ_local scales `ρ_dev` and `Var(D)` per pixel.
- `noise`: ρ_local sets the noise correlation length.

The field `F` is smooth, so it is generated at reduced resolution and upsampled, like halation.
By default layers have independent fields. An optional `clustering.layer_correlation` couples
them for creative effects.

### 8.7 Randomness and determinism

- All randomness comes from a counter-based hash (e.g. SplitMix64/PCG-style mixing) of
  `(seed, layer_id, population_id, cell_or_pixel_coords, purpose)`. There's no RNG state, so
  results are independent of tile order and thread count.
- `seed` is set in the stock and can be overridden per render ("re-roll" the grain).
- **Determinism target:** the same build on the same platform gives bit-identical output.
  Browser and native may differ in the last bits (e.g. FMA use). Cross-platform tests compare
  against a reference within a tolerance.

---

## 9. Stage 4: development

### 9.1 Process type

- `negative` (B&W or color negative): density forms where grains developed.
- `reversal` (slides, B&W reversal): the first development uses up the exposed grains. The dye
  (or silver) amount comes from the **undeveloped** remainder:
  `D_rev = f(ρ − ρ_dev)`. This uses the same tables and models with the complement.

### 9.2 Developer parameters

These are approximations, documented as such:

- `development.activity`: scales the effective quantum efficiency and fog probability
  (push > 1, pull < 1).
- `development.contrast`: scales the density produced per developed grain (developed silver
  mass, dye yield), which raises gamma.
- `development.exhaustion` (adjacency / edge effects): developer runs out near dense areas.
  This gives stronger edges and Mackie lines:
  `D' = D + e · (D − blur(D, r_e))`.

### 9.3 Color specifics

- **Dye formation:** each emulsion layer names the dye it forms. Several layers can form the
  same dye (fast and slow sublayers). Dye amount per dye `d`:
  `A_d = Σ_{layers→d} D_layer`, with coupler saturation `A_d ← A_max · (1 − exp(−A_d / A_max))`.
- **Interlayer (DIR) effects:** inhibitors released when layer *i* develops slow down
  development in layer *j* nearby:
  `D_j' = D_j − Σ_i m_ij · blur(D_i, r_ij)`.
  The matrix `m` (with radii) is a major source of a stock's color "character" and saturation.
  It's optional and configurable.
- **Masking couplers:** for each dye with a mask, unreacted coupler adds colored density, which
  decreases as dye forms:
  `mask_d(λ) = m_d(λ) · (1 − A_d / A_max)`. This produces the orange base.
- **Bleach:** silver is removed by default. `bleach_bypass: 0..1` keeps that fraction of the
  silver as neutral density, a real lab process and a creative control.

### 9.4 Black and white

The silver density plane is the result (plus base + fog). Silver is treated as spectrally
neutral, with an optional `silver_tone` curve for warm or cold tone.

---

## 10. Stage 5: output (negative → viewable image)

Spectral density per pixel:

```
D(λ) = D_base(λ) + Σ_d A_d · ε_d(λ) + Σ_d mask_d(λ) + D_silver · ε_silver(λ)
T(λ) = 10^(−D(λ))
```

This is the only stage with real per-pixel spectral work: about 36 bins (10 nm), times the
number of dyes, plus the integration. For 3 dyes it can optionally become a 3D table over
(A_y, A_m, A_c) plus the silver term.

### 10.1 Scan

A scanner model integrates `I(λ) · T(λ) · s_c(λ)` over a light source `I` and sensor
sensitivities `s_c`. Built-in profiles include a generic RGB scanner and narrowband RGB LEDs,
each with its own crossover look. Then:

- **Color negative inversion:** divide by the unexposed base, convert to per-channel density,
  invert, and apply per-channel levels/contrast. There's an automatic mode (like a lab scan) and
  a manual one.
- **Positive (slides):** use the scan directly with a color transform to output.
- **B&W:** invert or keep as positive.

### 10.2 Print

Optical printing: paper is **just another stock** (YAML, same schema, `support: reflective`).

- Printing light `I(λ) · T(λ)` exposes the paper's layers. The full pipeline runs again: the
  paper usually uses `statistical` or no grain, small scatter and no halation.
- The paper's reflection density → spectral reflectance → viewed under D50/D65 → CIE XYZ →
  output RGB.

This is the most authentic path for color negatives, since a negative's design assumes a
print paper, and it reuses all existing code.

### 10.3 Output encoding

Scene → display mapping, gamut mapping to sRGB/P3/Rec.2020, encoding with the transfer
function, dithering for 8-bit output, and an embedded ICC profile in the CLI.

---

## 11. Stock format (YAML)

Format notes:
- YAML is primary. JSON is accepted, since any JSON document is valid YAML.
- The format is defined by Rust types (serde). A **JSON Schema** is generated from those types,
  for validation, editor autocomplete and generating the web UI's controls.
- Every file has a `version`.

### 11.1 Example

```yaml
version: 1
name: Fictional 400 Color Negative
extends: presets/base-color-negative.yaml   # inherit and override (deep merge; lists replace)

format: { width_mm: 36, height_mm: 24 }     # can be overridden per render
process: negative                            # negative | reversal
speed: { iso: 400 }                          # or { kappa: ... } for direct control
seed: 1234

curves:                                      # named, reusable spectral curves
  blue_sens:   { file: curves/fic400/blue.csv, scale: log10 }  # datasheets give log sensitivity
  green_sens:  { gaussian: { peak_nm: 545, width_nm: 35 } }
  red_sens:    { file: curves/fic400/red.csv, scale: log10 }
  yellow_dye:  { file: curves/fic400/yellow_dye.csv }
  magenta_dye: { file: curves/fic400/magenta_dye.csv }
  cyan_dye:    { file: curves/fic400/cyan_dye.csv }
  yellow_filt: { samples: [[400, 0.05], [450, 0.1], [500, 0.9], [550, 1.0], [730, 1.0]] }

grain_defaults:
  model: auto                                # physical | statistical | noise | auto
  auto_threshold: 0.5                        # use physical when mean grain radius ≥ 0.5 px
  clustering: { strength: 0.3, radius_um: 4.0 }
  physical: { mc_samples: 64 }

dyes:
  yellow:  { density: yellow_dye,  max: 3.0, mask: null }
  magenta: { density: magenta_dye, max: 3.0, mask: { curve: curves/fic400/mask_m.csv } }
  cyan:    { density: cyan_dye,    max: 3.0, mask: { curve: curves/fic400/mask_c.csv } }

layers:                                      # top → bottom, any number, any order
  - type: coating
    name: overcoat
    thickness_um: 1.0

  - type: emulsion
    name: blue_fast
    thickness_um: 3.0
    scatter: 0.5
    sensitivity: blue_sens
    dye: { name: yellow, yield: 1.0, cloud_radius_um: 1.5 }
    grains:
      - share: 1.0
        density_per_um2: 0.8
        shape: tabular
        radius_um: { dist: lognormal, mean: 0.9, sigma: 0.3 }
        aspect: { min: 2, max: 8 }
        threshold: { mean: 4, jitter: 1 }
        efficiency: 0.5
        fog: 0.002

  - type: emulsion
    name: blue_slow
    thickness_um: 2.5
    scatter: 0.5
    sensitivity: blue_sens
    dye: { name: yellow, yield: 1.0, cloud_radius_um: 1.0 }
    grains:
      - share: 1.0
        density_per_um2: 1.5
        shape: octahedral
        radius_um: { dist: lognormal, mean: 0.4, sigma: 0.25 }
        threshold: { mean: 4, jitter: 1 }
        efficiency: 0.5

  - type: filter
    name: yellow_filter
    thickness_um: 1.0
    transmittance: yellow_filt

  - type: emulsion
    name: green_fast
    sensitivity: green_sens
    dye: { name: magenta, yield: 1.0, cloud_radius_um: 1.5 }
    grain: { model: physical }               # per-layer override of grain_defaults
    # ...

  - type: interlayer                          # spacer: only adds distance and scatter
    thickness_um: 1.0

  # ... green_slow, red_fast, red_slow, a fourth color layer, anything

interlayer_effects:                          # optional DIR matrix
  - { from: green_fast, to: red_fast, strength: 0.08, radius_um: 15 }
  - { from: red_fast,   to: green_fast, strength: 0.05, radius_um: 15 }

development:
  activity: 1.0
  contrast: 1.0
  exhaustion: { strength: 0.0, radius_um: 50 }
  bleach_bypass: 0.0

base:
  thickness_um: 125
  refractive_index: 1.5
  density: curves/fic400/base_density.csv
  reflectance: 0.04
  antihalation: 0.85                        # 0 = Cinestill-style, 1 = no halation light
  halation_profile: { core: 0.6, tail: 0.4 }
```

### 11.2 Layer types

| `type` | Purpose | Key fields |
|---|---|---|
| `emulsion` | Light-sensitive grains | `sensitivity`, `grains[]`, `dye` (color) or none (B&W), `thickness_um`, `scatter`, optional `absorption`, optional `grain` overrides |
| `filter` | Absorbs light for layers below | `transmittance`, `thickness_um` |
| `interlayer` | Spacer; adds distance and scatter | `thickness_um`, `scatter` |
| `coating` | Top coat / anti-scratch | `thickness_um`, optional `transmittance` |
| `antihalation` | Explicit anti-halation layer (alternative to `base.antihalation`) | `transmittance`, removed after processing |

There's no limit on the number or order of layers. Rules checked at compile time: dye names
must exist, at least one emulsion layer, curves must cover the sampled range (or extrapolate
with a warning).

### 11.3 Curves

A curve is one of:
- `{ file: path.csv }`: two columns, `nm,value`.
- `{ samples: [[nm, value], ...] }`: inline points.
- `{ gaussian: { peak_nm, width_nm, height? } }`, `{ sum: [...] }`, `{ product: [...] }`:
  parametric curves for invented or "weird" stocks.

`scale: linear | log10` covers datasheets that publish log sensitivity. Curves are resampled to
the internal grid once, at compile time.

### 11.4 Compilation

A YAML stock goes through these steps:
1. Load (resolve `extends`) and validate (schema + semantic checks).
2. Build the **compiled stock**:
   - resampled curves;
   - effective sensitivities;
   - the Stage 1 table (exposures + halation channels);
   - per-layer 1D grain tables (mean, second moment over log φ);
   - the solved `κ`;
   - the Stage 5 table (when applicable).

Compiled stocks are cached by content hash. Changing only render-time parameters
(`exposure_ev`, seed, output) doesn't trigger a recompile.

---

## 12. Performance plan

1. **Tables replace per-pixel spectral math** (Stage 1, grain moments, optionally Stage 5).
2. **Plane layout (structure of arrays), f32 math, f16 storage** for intermediate planes that
   must stay in memory across stages.
3. **Tiles with margins.** Processing runs in tiles (e.g. 256×256) with a margin equal to the
   largest local blur radius in that stage. Tiles are the unit of parallel work and keep memory
   bounded.
4. **Constant-cost blurs:** IIR Gaussians for scatter and noise shaping.
5. **Reduced-resolution fields** for smooth phenomena: halation, the clustering field, DIR
   blurs at large radii. This avoids huge margins.
6. **`auto` grain selection** keeps `physical` for cases where it changes the result.
7. **SIMD:** WASM SIMD128 in the browser; native SIMD in the CLI (via `wide`, or `std::simd`
   once stable).
8. **Threading:** rayon over tiles in both targets (browser via `wasm-bindgen-rayon`, which
   needs cross-origin isolation).
9. **Preview path:**
   - Render at screen resolution with the same physical sizes. The footprint changes and the
     grain math stays consistent.
   - Use fewer `mc_samples` or the `noise` model for live slider changes, then refine.

### Benchmarks (in CI)

- Reference image: 4K, mixed content (skin, sky, highlights, deep shadows).
- Reference stocks: one B&W, one 7-layer color negative.
- Measured: wall time per stage and in total (native and headless-browser WASM), plus peak
  memory.
- The < 2 min browser target is tracked as a budget; regressions fail the build (with
  tolerance).

---

## 13. Calibration against datasheets

To make a preset match a real stock, `emulsion fit` adjusts parameters until simulated
measurements match published ones:

| Datasheet item | Simulated measurement | Parameters mainly affected |
|---|---|---|
| Spectral sensitivity | Exposure response per layer vs λ | `sensitivity` curves, filter/absorption |
| Characteristic curves (D vs log H) | Simulated step wedge | grain sizes, `threshold`, `efficiency`, density, `development` |
| Spectral dye density | Direct | dye curves |
| RMS granularity (48 µm aperture) | Simulated uniform patch | density, size distribution, clustering |
| MTF | Simulated sine/edge target | `scatter`, thickness, halation |

The fitting tool renders small synthetic targets, so it's fast. It uses a standard optimizer
(Nelder–Mead / CMA-ES) over the chosen parameters.

---

## 14. Milestones

| # | Scope | Done when |
|---|---|---|
| M0 | Workspace skeleton: `core`/`cli`/`wasm` crates, stock types + YAML loading + generated JSON Schema, curve resampling | `emulsion validate stock.yaml` works |
| M1 | B&W end to end, one or more emulsion layers: Stage 1 table, scatter, `statistical` grain, silver density, simple scan/inversion, CLI | 4K B&W render in CLI; benchmark recorded |
| M2 | `physical` and `noise` grain models, `auto`, clustering, determinism tests | Same stock looks consistent across models; zoomed crops show grains |
| M3 | Color negative: any number of layers, filters, dyes, masks, halation, scan inversion | 7-layer color stock renders; halation visible with `antihalation: 0` |
| M4 | WASM worker + minimal web UI: upload, pick stock, preview, export | 4K render in browser < 2 min |
| M5 | Print stage (paper stocks), reversal process, DIR effects, development controls, bleach bypass | Negative→print path; slide stock |
| M6 | Calibration tool + first presets | Presets fitted to datasheets within agreed error |
| M7 (opt.) | GPU path for grain and blurs | Interactive full-quality preview |

---

## 15. Open questions

1. **Preset naming.** Brand names are trademarks. Decide between descriptive names (e.g.
   "Portrait 400 color negative") with documented "fitted to" notes, and other options.
   Get advice before publishing.
2. **Datasheet data licensing.** Curves digitized from datasheets: check whether we can ship
   them, or ship fitted parameters only.
3. **Browser hosting.** Cross-origin isolation is required for threads; confirm the hosting
   choice supports the headers.
4. **Web UI framework** and how much of the stock editor to expose in the UI vs YAML only.
5. **RAW support timing** and library choice (`rawler` / `rawloader` / LibRaw via WASM).
6. **Default output path for color negatives:** scan (simpler, familiar) or print (more
   authentic).
7. **License** for the project and for user-contributed stocks.

---

## References

- W. Jakob, J. Hanika. *A Low-Dimensional Function Space for Efficient Spectral Upsampling.*
  Computer Graphics Forum (Eurographics), 2019.
- A. Newson, J. Delon, B. Galerne. *A Stochastic Film Grain Model for Resolution-Independent
  Rendering.* Computer Graphics Forum, 2017.
- T. H. James (ed.). *The Theory of the Photographic Process*, 4th ed. Macmillan, 1977.
- Selwyn's granularity law; Nutting's formula for silver density. Both are covered in James
  (above).
- I. T. Young, L. J. van Vliet. *Recursive implementation of the Gaussian filter.* Signal
  Processing, 1995.
- Manufacturer technical datasheets (characteristic curves, spectral sensitivity, dye density,
  RMS granularity, MTF) for calibration.
