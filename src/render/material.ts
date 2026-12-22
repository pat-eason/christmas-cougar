/**
 * One stylised shader for the whole game: painted textures, a soft two-tone
 * ramp with cool shadows, rim light and ink outlines for characters. Building
 * light comes from a per-floor lightmap (see lightgrid.ts).
 */
import * as THREE from 'three';
import { FLASHLIGHT_COS, FLASHLIGHT_RANGE } from '../sim/illumination';
import { FLOOR_H } from '../sim/config';
import { texture, type TextureKey } from './textures';

const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
blank.needsUpdate = true;

export const MAX_LIGHTS = 10;
export const MAX_WINDOWS = 8;
/** How the two shadow atlases are cut up: furniture is kept, characters redrawn. */
export const SHADOW_TILES = { static: new THREE.Vector2(5, 4), dynamic: new THREE.Vector2(2, 2) };

function atlas(width: number, height: number): THREE.WebGLRenderTarget {
  const depth = new THREE.DepthTexture(width, height);
  // Comparing in the sampler gives smoothed edges for free.
  depth.compareFunction = THREE.LessEqualCompare;
  depth.minFilter = depth.magFilter = THREE.LinearFilter;
  return new THREE.WebGLRenderTarget(width, height, { depthTexture: depth });
}
export const staticShadows = atlas(2560, 2048);
export const dynamicShadows = atlas(1024, 1024);

const many = <T>(n: number, make: () => T): T[] => Array.from({ length: n }, make);

/** Filled in by lighting.ts each frame. */
const lightUniforms = {
  roomTex: { value: blank as THREE.Texture },
  shadowStatic: { value: staticShadows.depthTexture as THREE.Texture },
  shadowDynamic: { value: dynamicShadows.depthTexture as THREE.Texture },
  beamCount: { value: 0 },
  beamPos: { value: many(4, () => new THREE.Vector4()) },
  beamDir: { value: many(4, () => new THREE.Vector3()) },
  lightCount: { value: 0 },
  lightPos: { value: many(MAX_LIGHTS, () => new THREE.Vector4()) },
  lightColor: { value: many(MAX_LIGHTS, () => new THREE.Vector4()) },
  lightTile: { value: many(MAX_LIGHTS, () => new THREE.Vector4(-1, -1, 0, 0)) },
  lightMatrix: { value: many(MAX_LIGHTS, () => new THREE.Matrix4()) },
  windowCount: { value: 0 },
  windowPos: { value: many(MAX_WINDOWS, () => new THREE.Vector4()) },
  windowDir: { value: many(MAX_WINDOWS, () => new THREE.Vector4()) },
};

export const shared = {
  ...lightUniforms,
  lightTex: { value: blank as THREE.Texture },
  grid: { value: new THREE.Vector3(1, 1, 1) },
  night: { value: 0 },
  fogColor: { value: new THREE.Color(0x0c1330) },
  fogRange: { value: new THREE.Vector2(12, 40) },
};

const vertexShader = /* glsl */ `
attribute vec3 vcolor;
#include <common>
#include <skinning_pars_vertex>
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vColor;
varying vec2 vUv;
void main() {
  vec3 objectNormal = vec3(normal);
  vec3 transformed = vec3(position);
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  vec4 world = modelMatrix * vec4(transformed, 1.0);
  vec3 n = normalize(mat3(modelMatrix) * objectNormal);
  #ifdef OUTLINE
  // Push the back faces out to draw an ink line, thicker the further away.
  world.xyz += n * (0.0055 + 0.0016 * distance(world.xyz, cameraPosition));
  #endif
  vWorld = world.xyz;
  vNormal = n;
  vColor = vcolor;
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const fragmentShader = /* glsl */ `
uniform sampler2D map;
uniform sampler2D lightTex;
uniform vec3 grid;
uniform float night;
uniform float useGrid;
uniform float emissive;
uniform float rim;
uniform vec3 flatLight;
uniform vec3 fogColor;
uniform vec2 fogRange;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vColor;
varying vec2 vUv;

#ifdef LIT
precision highp sampler2DShadow;
uniform sampler2D roomTex;
uniform sampler2DShadow shadowStatic;
uniform sampler2DShadow shadowDynamic;
uniform int beamCount;
uniform vec4 beamPos[4];
uniform vec3 beamDir[4];
uniform int lightCount;
uniform vec4 lightPos[${MAX_LIGHTS}];
uniform vec4 lightColor[${MAX_LIGHTS}];
// Shadow tile for furniture and for characters, and how much the light pools downward.
uniform vec4 lightTile[${MAX_LIGHTS}];
uniform mat4 lightMatrix[${MAX_LIGHTS}];
uniform int windowCount;
uniform vec4 windowPos[${MAX_WINDOWS}];
uniform vec4 windowDir[${MAX_WINDOWS}];

float shadowAt(sampler2DShadow map_, vec3 at, float tile, vec2 cells, vec2 texel) {
  vec2 cell = vec2(mod(tile, cells.x), floor((tile + 0.5) / cells.x));
  vec2 uv = (cell + clamp(at.xy, 0.005, 0.995)) / cells;
  return 0.25 * (texture(map_, vec3(uv + texel * vec2(-0.9, -0.4), at.z)) + texture(map_, vec3(uv + texel * vec2(0.4, -0.9), at.z))
    + texture(map_, vec3(uv + texel * vec2(0.9, 0.4), at.z)) + texture(map_, vec3(uv + texel * vec2(-0.4, 0.9), at.z)));
}

/** Everything that shines straight on this point. */
vec3 directLight(vec3 N, float level) {
  vec2 at = vWorld.xz + N.xz * 0.14;
  float room = floor(texture2D(roomTex, vec2(at.x / grid.x, (level + clamp(at.y / grid.y, 0.001, 0.999)) / grid.z)).r * 255.0 + 0.5);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= lightCount) break;
    // Walls stop light: only the room a lamp is in can see it.
    if (abs(lightColor[i].w - room) > 0.5) continue;
    vec3 to = lightPos[i].xyz - vWorld;
    float d2 = dot(to, to);
    float r2 = lightPos[i].w * lightPos[i].w;
    if (d2 >= r2) continue;
    float fall = 1.0 - d2 / r2;
    fall *= fall;
    vec3 L = to * inversesqrt(d2);
    float ndl = dot(N, L);
    // Characters shade in soft bands; rooms roll off smoothly.
    float facing = rim > 0.0 ? smoothstep(-0.12, 0.34, ndl) : clamp((ndl + 0.12) / 1.12, 0.0, 1.0);
    if (facing <= 0.0) continue;
    // A shaded fitting throws most of its light down, leaving the walls to fall away.
    facing *= mix(1.0, mix(0.22, 1.0, smoothstep(0.3, 0.92, L.y)), lightTile[i].z);
    float shade = 1.0;
    vec4 p = lightMatrix[i] * vec4(vWorld + N * 0.045 + L * 0.03, 1.0);
    if (p.w > 0.0) {
      vec3 s = p.xyz / p.w * 0.5 + 0.5;
      if (s.x > 0.0 && s.x < 1.0 && s.y > 0.0 && s.y < 1.0 && s.z < 1.0) {
        s.z -= 0.0012;
        if (lightTile[i].x > -0.5) shade *= shadowAt(shadowStatic, s, lightTile[i].x, vec2(5.0, 4.0), vec2(1.0 / 2560.0, 1.0 / 2048.0));
        if (lightTile[i].y > -0.5) shade *= shadowAt(shadowDynamic, s, lightTile[i].y, vec2(2.0, 2.0), vec2(1.0 / 1024.0));
      }
    }
    sum += lightColor[i].rgb * (fall * facing * shade);
  }
  // A broad soft edge around a small warm centre, clipped at room walls.
  for (int i = 0; i < 4; i++) {
    if (i >= beamCount) break;
    if (abs(beamPos[i].w - room) > 0.5) continue;
    vec3 ray = vWorld - beamPos[i].xyz;
    float distanceToLight = max(length(ray), 0.001);
    ray /= distanceToLight;
    float aim = dot(ray, beamDir[i]);
    float cone = smoothstep(${FLASHLIGHT_COS - 0.16}, 0.96, aim) + 0.45 * smoothstep(0.94, 0.99, aim);
    float fade = 1.0 - smoothstep(0.35, ${FLASHLIGHT_RANGE}, distanceToLight);
    sum += vec3(1.0, 0.87, 0.58) * cone * fade * max(0.0, dot(N, -ray));
  }
  // Moonlight, traced back through the window it came in by: frame, cross bars and all.
  for (int i = 0; i < ${MAX_WINDOWS}; i++) {
    if (i >= windowCount) break;
    if (abs(windowPos[i].w - room) > 0.5) continue;
    vec3 dir = windowDir[i].xyz;
    bool alongZ = windowDir[i].w > 0.5;
    float travel = alongZ ? (vWorld.x - windowPos[i].x) / dir.x : (vWorld.z - windowPos[i].z) / dir.z;
    if (travel <= 0.0) continue;
    vec3 hit = vWorld - dir * travel;
    float across = abs(alongZ ? hit.z - windowPos[i].z : hit.x - windowPos[i].x);
    float up = hit.y - windowPos[i].y;
    float pane = (1.0 - smoothstep(0.31, 0.35, across)) * smoothstep(1.04, 1.09, up) * (1.0 - smoothstep(2.01, 2.06, up));
    pane *= smoothstep(0.016, 0.04, across) * smoothstep(0.016, 0.04, abs(up - 1.55));
    float facing = clamp(dot(N, -dir) * 0.8 + 0.3, 0.0, 1.0);
    sum += vec3(0.34, 0.48, 0.9) * (pane * facing * (1.0 - smoothstep(3.0, 6.5, travel)));
  }
  return sum;
}
#endif

void main() {
  vec4 paint = texture2D(map, vUv);
  #ifdef DECAL
  if (paint.a < 0.02) discard;
  #endif
  vec3 base = paint.rgb * vColor;
  vec3 light = flatLight;
  vec3 direct = vec3(0.0);
  if (useGrid > 0.5) {
    // Step off the surface so a wall samples the room it faces.
    vec2 at = vWorld.xz + vNormal.xz * 0.24;
    float level = clamp(floor((vWorld.y + vNormal.y * 0.05 + 0.02) / ${FLOOR_H.toFixed(1)}), 0.0, grid.z - 1.0);
    vec2 st = vec2(clamp(at.x / grid.x, 0.001, 0.999), (level + clamp(at.y / grid.y, 0.002, 0.998)) / grid.z);
    vec4 lit = texture2D(lightTex, st);
    light = lit.rgb * 1.6;
    float above = vWorld.y - level * ${FLOOR_H.toFixed(1)};
    // Contact shadow on floors, and a soft gradient up every wall.
    if (vNormal.y > 0.7 && above < 0.06) light *= lit.a;
    else if (abs(vNormal.y) < 0.4) {
      light *= mix(0.8, 1.0, smoothstep(0.0, 0.7, above)) * mix(1.0, 0.86, smoothstep(${(FLOOR_H - 0.8).toFixed(1)}, ${FLOOR_H.toFixed(1)}, above));
    }
    #ifdef LIT
    direct = directLight(normalize(vNormal), level) * mix(0.62, 1.0, lit.a);
    #endif
  }
  if (night > 0.5) {
    // Cat eyes: a teal lift over everything, so shadows keep their shape.
    light = light * 0.8 + vec3(0.13, 0.23, 0.24);
    direct *= 0.7;
  }
  vec3 N = normalize(vNormal);
  vec3 V = normalize(cameraPosition - vWorld);
  float band = smoothstep(-0.35, 0.65, dot(N, normalize(vec3(0.42, 0.78, 0.46))));
  vec3 ramp = mix(vec3(0.68, 0.66, 0.9), vec3(1.14, 1.09, 1.0), band);
  vec3 color = base * (light * ramp + direct);
  // Roll off the highlights so a face under a lamp never burns out.
  vec3 over = max(color - 0.7, 0.0);
  color = min(color, vec3(0.7)) + over / (1.0 + over * 3.3);
  if (rim > 0.0) {
    float edge = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.6);
    color += edge * rim * (light * 0.4 + direct * 0.22 + vec3(0.14, 0.21, 0.4));
  }
  color = mix(color, base, emissive);
  #ifdef OUTLINE
  color = vec3(0.07, 0.04, 0.1) * (0.5 + light * 0.5);
  #endif
  float fog = smoothstep(fogRange.x, fogRange.y, distance(vWorld, cameraPosition)) * (1.0 - emissive * 0.7);
  #ifdef DECAL
  gl_FragColor = vec4(mix(color, fogColor, fog), paint.a);
  #else
  gl_FragColor = vec4(mix(color, fogColor, fog), 1.0);
  #endif
}`;

const cache = new Map<string, THREE.ShaderMaterial>();

export interface MaterialOptions {
  emissive?: number;
  /** Use a constant light instead of the building's lightmap. */
  flat?: THREE.ColorRepresentation;
  /** Strength of the back-light on silhouettes. */
  rim?: number;
  /** Skinned meshes need their own program. */
  skinned?: boolean;
  outline?: boolean;
  /** Artwork with transparency laid over a surface: painted faces. */
  decal?: THREE.Texture;
}

export function material(key: TextureKey, options: MaterialOptions = {}): THREE.ShaderMaterial {
  const { emissive = 0, flat, rim = 0, skinned = false, outline = false, decal } = options;
  const id = `${decal?.uuid ?? ''}|${outline ? '' : key}|${emissive}|${flat ?? ''}|${rim}|${skinned}|${outline}`;
  let mat = cache.get(id);
  if (mat) return mat;
  mat = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    // Only surfaces in a building answer to its lamps.
    defines: { ...(outline ? { OUTLINE: '' } : decal ? { DECAL: '' } : {}), ...(flat === undefined && !outline ? { LIT: '' } : {}) },
    transparent: !!decal,
    polygonOffset: !!decal,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    side: outline ? THREE.BackSide : THREE.FrontSide,
    // Ink is painted under the whole character, so limbs never cut across the body.
    depthWrite: !outline && !decal,
    uniforms: {
      map: { value: decal ?? texture(outline ? 'white' : key) },
      lightTex: shared.lightTex,
      grid: shared.grid,
      night: shared.night,
      ...lightUniforms,
      fogColor: shared.fogColor,
      fogRange: shared.fogRange,
      useGrid: { value: flat === undefined ? 1 : 0 },
      flatLight: { value: new THREE.Color(flat ?? 0xffffff) },
      emissive: { value: emissive },
      rim: { value: rim },
    },
  });
  cache.set(id, mat);
  return mat;
}

/** A copy of a material that shares everything except the named uniforms, so they can be animated on their own. */
export function variant(base: THREE.ShaderMaterial, own: string[]): THREE.ShaderMaterial {
  const { vertexShader, fragmentShader, defines, transparent, side, depthWrite, polygonOffset, polygonOffsetFactor, polygonOffsetUnits } = base;
  const copy = new THREE.ShaderMaterial({
    vertexShader, fragmentShader, defines, transparent, side, depthWrite, polygonOffset, polygonOffsetFactor, polygonOffsetUnits,
  });
  copy.uniforms = { ...base.uniforms };
  for (const name of own) {
    const { value } = base.uniforms[name];
    copy.uniforms[name] = { value: value instanceof THREE.Color ? value.clone() : value };
  }
  return copy;
}
