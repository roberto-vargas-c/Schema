// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { MIN_OPACITY, rhinoMaterialLook } from "../src/lib/board/rhinoMaterial";

const near = (a: number[], b: number[]) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 0.005, `${a} is not ${b}`));

test("a classic Rhino material keeps its color and turns its gloss into shine", () => {
  const matte = rhinoMaterialLook({ name: "Concrete", diffuseColor: { r: 150, g: 150, b: 145 }, shine: 0 });
  assert.equal(matte.name, "Concrete");
  near(matte.color, [150 / 255, 150 / 255, 145 / 255]);
  assert.equal(matte.metalness, 0);
  assert.equal(matte.opacity, 1);
  assert.equal(matte.emissive, undefined);
  const glossy = rhinoMaterialLook({ diffuseColor: { r: 200, g: 30, b: 30 }, shine: 255 });
  assert.ok(glossy.roughness < matte.roughness - 0.4);
});

test("a reflective classic material is a metal in the color of its reflection, or a coated one with Fresnel reflections", () => {
  const chrome = rhinoMaterialLook({ diffuseColor: { r: 0, g: 0, b: 0 }, reflectionColor: { r: 255, g: 255, b: 255 }, reflectivity: 1 });
  assert.equal(chrome.metalness, 1);
  near(chrome.color, [1, 1, 1]);
  assert.ok(chrome.roughness <= 0.1 + 1e-9);
  const lacquer = rhinoMaterialLook({ diffuseColor: { r: 20, g: 40, b: 200 }, reflectivity: 0.6, fresnelReflections: true });
  assert.equal(lacquer.metalness, 0);
  assert.equal(lacquer.clearcoat, 0.6);
  near(lacquer.color, [20 / 255, 40 / 255, 200 / 255]);
});

test("glass is see-through but never vanishes", () => {
  const glass = rhinoMaterialLook({ diffuseColor: { r: 160, g: 200, b: 220 }, transparency: 0.7 });
  assert.ok(Math.abs(glass.opacity - 0.3) < 1e-9);
  assert.ok(glass.roughness <= 0.25);
  assert.equal(rhinoMaterialLook({ transparency: 1 }).opacity, MIN_OPACITY);
  assert.equal(rhinoMaterialLook({ pbrSupported: true, pbr: { opacity: 0 } }).opacity, MIN_OPACITY);
});

test("a physically based material uses its own numbers", () => {
  const gold = rhinoMaterialLook({
    name: "Gold", diffuseColor: { r: 126, g: 126, b: 126 }, shine: 255, pbrSupported: true,
    pbr: { baseColor: { r: 1, g: 0.77, b: 0.34 }, metallic: 1, roughness: 0.25, opacity: 1, clearcoat: 0.5, clearcoatRoughness: 0.2, emissionColor: { r: 0, g: 0, b: 0 } },
  });
  near(gold.color, [1, 0.77, 0.34]);
  assert.equal(gold.metalness, 1);
  assert.equal(gold.roughness, 0.25);
  assert.equal(gold.clearcoat, 0.5);
  assert.equal(gold.emissive, undefined);
  near(rhinoMaterialLook({ pbrSupported: true, pbr: { emissionColor: { r: 1, g: 0.5, b: 0 } } }).emissive!, [1, 0.5, 0]);
});

test("numbers a damaged file leaves out or gets wrong don't break the material", () => {
  const odd = rhinoMaterialLook({ diffuseColor: { r: 10, g: 20, b: 30 }, pbrSupported: true, pbr: { baseColor: { r: null, g: null, b: null }, roughness: NaN, metallic: 7 } });
  near(odd.color, [10 / 255, 20 / 255, 30 / 255]);
  assert.equal(odd.metalness, 1);
  assert.ok(odd.roughness > 0 && odd.roughness <= 1);
  const empty = rhinoMaterialLook({});
  assert.equal(empty.name, "");
  for (const v of [...empty.color, empty.roughness, empty.metalness, empty.opacity]) assert.ok(Number.isFinite(v));
});
