# Emulsion

Physically based film emulation for photos: light reaching layers of silver
halide grains, development, dyes, and scanning or printing. Film stocks are
YAML files with any number of layers, so you can recreate real stocks or invent
new ones.

Written in TypeScript. Runs in the browser (in Web Workers) and as a CLI.

## Layout

```
src/
  core/            the simulation; no browser or Node APIs allowed
    plane/         step 0: Float32Array image planes
    colorspace/    step 0: encoded sRGB <-> linear RGB
    stock/         step 1: film stock YAML
    spectral/      step 2: wavelengths, layer exposure
    optics/        step 3: scattering, halation
    grain/         step 4: grain models
    develop/       step 5: silver/dye density
    output/        step 6: negative -> scan or print -> RGB
    pipeline/      step 7: stage order, tiles
  cli/             command-line tool, image files via Node
  web/             browser page, image decoding via the browser
  worker/          Web Worker that runs the core
stocks/            film stock definitions
testdata/          images and files used by tests
```

## Commands

```
yarn cli         run the command-line tool
yarn dev         browser version with live reload
yarn build       production web build into dist/
yarn test        run tests once (yarn test:watch to rerun on save)
yarn typecheck   check types
```
