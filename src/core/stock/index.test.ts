import { describe, expect, test } from "vitest";
import { parseStock } from "./index";
import simpleBw from "../../../stocks/simple-bw.yaml?raw"; // the file as text

describe("parseStock reads a film", () => {
  test("name and speed", () => {
    const stock = parseStock(simpleBw);
    expect(stock.name).toBe("Simple B&W 100");
    expect(stock.iso).toBe(100);
  });

  test("halation", () => {
    expect(parseStock(simpleBw).halation).toEqual({ radiusUm: 150, strength: 0.03 });
  });

  test("layers", () => {
    const { layers } = parseStock(simpleBw);
    expect(layers.length).toBe(1);
    expect(layers[0].type).toBe("emulsion");
    expect(layers[0].name).toBe("main");
  });

  test("sensitivity as [wavelength, value] pairs", () => {
    const { sensitivity } = parseStock(simpleBw).layers[0];
    expect(sensitivity.length).toBe(7);
    expect(sensitivity[0]).toEqual([400, 0.8]);
    expect(sensitivity[6]).toEqual([700, 0]);
  });

  test("scatter", () => {
    expect(parseStock(simpleBw).layers[0].scatterUm).toBe(4);
  });

  test("grains", () => {
    const { grains } = parseStock(simpleBw).layers[0];
    expect(grains).toEqual([
      { radiusUm: 0.4, radiusSpread: 0.3, perUm2: 8, threshold: 4 },
    ]);
  });
});

// Each test breaks one thing in a good film. The error must mention the name of
// the broken field, so whoever wrote the film knows what to fix.
// Expects your own error that names the field, not a crash. A crash is a
// TypeError, e.g. "layer.grains is not iterable", which also contains the word.
const expectOwnError = (text: string, field: RegExp) => {
  let error: unknown;
  try {
    parseStock(text);
  } catch (e) {
    error = e;
  }
  expect(error, "should throw").toBeInstanceOf(Error);
  expect(error, "should be your own error, not a crash").not.toBeInstanceOf(TypeError);
  expect((error as Error).message).toMatch(field);
};

describe("parseStock rejects a broken film", () => {
  const good = `
name: Test film
iso: 100
layers:
  - type: emulsion
    name: main
    sensitivity: [[400, 1], [500, 1], [700, 0]]
    grains:
      - { radiusUm: 0.4, radiusSpread: 0.3, perUm2: 8, threshold: 4 }
`;

  test("the unbroken version is accepted", () => {
    expect(parseStock(good).name).toBe("Test film");
  });

  test("no name", () => {
    expect(() => parseStock(good.replace("name: Test film", ""))).toThrow(/name/);
  });

  test("name with no value", () => {
    expect(() => parseStock(good.replace("name: Test film", "name:"))).toThrow(/name/);
    expect(() => parseStock(good.replace("name: Test film", 'name: ""'))).toThrow(/name/);
  });

  test("iso is not a positive number", () => {
    expect(() => parseStock(good.replace("iso: 100", "iso: 0"))).toThrow(/iso/);
    expect(() => parseStock(good.replace("iso: 100", "iso: fast"))).toThrow(/iso/);
    expect(() => parseStock(good.replace("iso: 100", 'iso: "400"'))).toThrow(/iso/);
  });

  test("no layers", () => {
    expect(() => parseStock("name: Test film\niso: 100\nlayers: []")).toThrow(/layers/);
    expect(() => parseStock("name: Test film\niso: 100")).toThrow(/layers/);
  });

  test("a layer without sensitivity", () => {
    const broken = good.replace("    sensitivity: [[400, 1], [500, 1], [700, 0]]\n", "");
    expectOwnError(broken, /sensitivity/);
  });

  test("a layer without grains", () => {
    const broken = good.replace(/    grains:\n.*\n/, "");
    expectOwnError(broken, /grains/);
  });

  test("wavelengths are not in increasing order", () => {
    const broken = good.replace("[400, 1], [500, 1]", "[500, 1], [400, 1]");
    expect(() => parseStock(broken)).toThrow(/sensitivity/);
  });

  test("grain radius is not positive", () => {
    expect(() => parseStock(good.replace("radiusUm: 0.4", "radiusUm: 0"))).toThrow(/radiusUm/);
    expect(() => parseStock(good.replace("radiusUm: 0.4", "radiusUm: big"))).toThrow(/radiusUm/);
  });

  test("a misspelled field is an error, not silently ignored", () => {
    const typo = good.replace("    grains:", "    scaterUm: 4\n    grains:");
    expectOwnError(typo, /scaterUm/);
    expectOwnError(good.replace("iso: 100", "iso: 100\nisoo: 200"), /isoo/);
  });

  test("every problem is reported at once, with where it is", () => {
    const broken = good.replace("iso: 100", "iso: 0").replace("radiusUm: 0.4", "radiusUm: -1");
    expectOwnError(broken, /iso/);
    expectOwnError(broken, /layers\[0\]\.grains\[0\]\.radiusUm/);
  });

  test("scatterUm is not a number of 0 or more", () => {
    const withScatter = (value: string) => good.replace("    grains:", `    scatterUm: ${value}\n    grains:`);
    expectOwnError(withScatter("-1"), /scatterUm/);
    expectOwnError(withScatter("wide"), /scatterUm/);
    expectOwnError(withScatter('"4"'), /scatterUm/);
  });
});

describe("scatterUm is optional", () => {
  const film = (scatter: string) => `
name: Test film
iso: 100
layers:
  - type: emulsion
    name: main
    sensitivity: [[400, 1], [700, 0]]
${scatter}
    grains:
      - { radiusUm: 0.4, radiusSpread: 0.3, perUm2: 8, threshold: 4 }
`;

  test("left out means 0: no scattering", () => {
    expect(parseStock(film("")).layers[0].scatterUm).toBe(0);
  });

  test("0 is allowed", () => {
    expect(parseStock(film("    scatterUm: 0")).layers[0].scatterUm).toBe(0);
  });

  test("decimals are allowed", () => {
    expect(parseStock(film("    scatterUm: 2.5")).layers[0].scatterUm).toBe(2.5);
  });

  test("each layer keeps its own value", () => {
    const twoLayers = film("    scatterUm: 1") + `  - type: emulsion
    name: bottom
    sensitivity: [[400, 1], [700, 0]]
    scatterUm: 3
    grains:
      - { radiusUm: 0.4, radiusSpread: 0.3, perUm2: 8, threshold: 4 }
`;
    const { layers } = parseStock(twoLayers);
    expect(layers.map((layer) => layer.scatterUm)).toEqual([1, 3]);
  });
});

describe("halation is optional", () => {
  const film = (halation: string) => `
name: Test film
iso: 100
${halation}
layers:
  - type: emulsion
    name: main
    sensitivity: [[400, 1], [700, 0]]
    grains:
      - { radiusUm: 0.4, radiusSpread: 0.3, perUm2: 8, threshold: 4 }
`;

  test("left out means no halation", () => {
    expect(parseStock(film("")).halation).toEqual({ radiusUm: 0, strength: 0 });
  });

  test("values are read", () => {
    const stock = parseStock(film("halation: { radiusUm: 200, strength: 0.1 }"));
    expect(stock.halation).toEqual({ radiusUm: 200, strength: 0.1 });
  });

  test("0 is allowed for both", () => {
    const stock = parseStock(film("halation: { radiusUm: 0, strength: 0 }"));
    expect(stock.halation).toEqual({ radiusUm: 0, strength: 0 });
  });

  test("halation must be a group of values", () => {
    expectOwnError(film("halation: lots"), /halation/);
    expectOwnError(film("halation: 5"), /halation/);
    expectOwnError(film("halation: [150, 0.03]"), /halation/);
    expectOwnError(film("halation:"), /halation/); // empty in YAML is null
  });

  test("radiusUm must be a number of 0 or more", () => {
    expectOwnError(film("halation: { radiusUm: -1, strength: 0.1 }"), /halation\.radiusUm/);
    expectOwnError(film("halation: { radiusUm: wide, strength: 0.1 }"), /halation\.radiusUm/);
    expectOwnError(film("halation: { strength: 0.1 }"), /halation\.radiusUm/);
  });

  test("strength must be a number of 0 or more", () => {
    expectOwnError(film("halation: { radiusUm: 150, strength: -0.1 }"), /halation\.strength/);
    expectOwnError(film('halation: { radiusUm: 150, strength: "0.1" }'), /halation\.strength/);
    expectOwnError(film("halation: { radiusUm: 150 }"), /halation\.strength/);
  });
});
