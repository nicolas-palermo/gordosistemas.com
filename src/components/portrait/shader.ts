import { GHOST_ALPHA, GHOST_OFFSET_COLS } from "./theme";

export const MAX_BANDS = 32;
export const NO_SWAP = 255;
export const HEADER_FLOATS = 24;
export const BAND_FLOATS = 8;

export const SHADER = `
struct Band {
  area: vec4f,
  shift: f32,
  split: f32,
}

struct Scene {
  size: vec2f,
  grid: vec2f,
  background: vec4f,
  foreground: vec4f,
  ghostA: vec4f,
  ghostB: vec4f,
  multiply: f32,
  bandCount: f32,
  bands: array<Band, ${String(MAX_BANDS)}>,
}

@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var mask: texture_2d<f32>;
@group(0) @binding(2) var maskSampler: sampler;
@group(0) @binding(3) var swaps: texture_2d<u32>;

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let corner = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return vec4f(corner * 2.0 - 1.0, 0.0, 1.0);
}

fn coverage(pixel: vec2f) -> f32 {
  let uv = pixel / scene.size;
  let inside = all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0));
  return select(0.0, textureSampleLevel(mask, maskSampler, uv, 0.0).a, inside);
}

fn ink(amount: f32) -> vec3f {
  return mix(scene.background.rgb, scene.foreground.rgb, amount);
}

fn ghost(color: vec3f, tint: vec3f, amount: f32) -> vec3f {
  let alpha = amount * ${String(GHOST_ALPHA)};
  let lighter = min(color + tint * alpha, vec3f(1.0));
  let multiplied = color * mix(vec3f(1.0), tint, alpha);
  return mix(lighter, multiplied, scene.multiply);
}

@fragment
fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let pixel = position.xy;
  let cellSize = scene.size / scene.grid;
  let cell = min(floor(pixel / cellSize), scene.grid - vec2f(1.0));
  var color = ink(coverage(pixel));
  let bandCount = u32(scene.bandCount);
  for (var index = 0u; index < bandCount; index++) {
    let band = scene.bands[index];
    if (all(cell >= band.area.xy) && all(cell < band.area.zw)) {
      let shifted = pixel - vec2f(band.shift * cellSize.x, 0.0);
      color = ink(coverage(shifted));
      if (band.split > 0.5) {
        let offset = vec2f(${String(GHOST_OFFSET_COLS)}.0 * cellSize.x, 0.0);
        color = ghost(color, scene.ghostA.rgb, coverage(shifted - offset));
        color = ghost(color, scene.ghostB.rgb, coverage(shifted + offset));
      }
    }
  }
  let source = textureLoad(swaps, vec2u(cell), 0).r;
  if (source != ${String(NO_SWAP)}u) {
    let offset = (f32(source) - cell.x) * cellSize.x;
    color = ink(coverage(pixel + vec2f(offset, 0.0)));
  }
  return vec4f(color, 1.0);
}
`;
