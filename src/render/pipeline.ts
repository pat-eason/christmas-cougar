/**
 * Renders at a console-era internal resolution and upscales it softly: lines
 * blended like an interlace flicker filter, wide bloom and a faint dither.
 * See docs/art-direction.md.
 */
import * as THREE from 'three';
import { staticShadows, dynamicShadows } from './material';

export const RESOLUTIONS = [
  { id: 'ps2', name: '448p (classic)', height: 448 },
  { id: '720', name: '720p', height: 720 },
  { id: '1080', name: '1080p', height: 1080 },
  { id: 'native', name: 'Native', height: 0 },
];

export interface Grade {
  /** 0..1, drains colour while the cougar focuses. */
  focus: number;
  /** 0..1 red pulse for danger or exhaustion. */
  danger: number;
  interlace: boolean;
}

const post = /* glsl */ `
uniform sampler2D frame;
uniform vec2 size;
uniform float time;
uniform float focus;
uniform float danger;
uniform float interlace;
varying vec2 vUv;
float bayer(vec2 p) {
  int x = int(mod(p.x, 4.0));
  int y = int(mod(p.y, 4.0));
  int i = x + y * 4;
  float m[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
  return m[i] / 16.0 - 0.5;
}
void main() {
  // Blend each line with its neighbours, as consoles did to calm interlace.
  vec2 texel = 1.0 / size;
  vec3 c = texture2D(frame, vUv).rgb * 0.5
    + texture2D(frame, vUv + vec2(0.0, texel.y * 0.85)).rgb * 0.19
    + texture2D(frame, vUv - vec2(0.0, texel.y * 0.85)).rgb * 0.19
    + texture2D(frame, vUv + vec2(texel.x * 0.8, 0.0)).rgb * 0.06
    + texture2D(frame, vUv - vec2(texel.x * 0.8, 0.0)).rgb * 0.06;
  // Soft glow around anything bright, the signature bloom of the era.
  vec2 spread = vec2(size.y / size.x, 1.0) / 95.0;
  vec3 glow = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7854 + 0.35;
    vec2 dir = vec2(cos(a), sin(a)) * spread;
    glow += max(texture2D(frame, vUv + dir).rgb - 0.68, 0.0);
    glow += max(texture2D(frame, vUv + dir * 2.4).rgb - 0.72, 0.0) * 0.7;
  }
  c += glow * 0.15;
  // Lifted, slightly blue blacks: night is never pure black.
  c = c * 0.965 + vec3(0.018, 0.016, 0.036);
  c = mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 1.16);
  float grey = dot(c, vec3(0.3, 0.6, 0.1));
  c = mix(c, vec3(grey) * vec3(0.55, 0.62, 0.9), focus * 0.75);
  vec2 d = vUv - 0.5;
  float edge = dot(d, d);
  c *= 1.0 - edge * (0.4 + focus * 0.8);
  c = mix(c, vec3(0.45, 0.02, 0.02), danger * smoothstep(0.08, 0.5, edge));
  vec2 cell = floor(vUv * size);
  c += (fract(sin(dot(cell + fract(time) * 97.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.012;
  c = floor(c * 96.0 + bayer(cell) + 0.5) / 96.0;
  c *= 1.0 - interlace * 0.14 * mod(cell.y, 2.0);
  gl_FragColor = vec4(c, 1.0);
}`;

export class Pipeline {
  readonly renderer: THREE.WebGLRenderer;
  // Multisampled, so smooth silhouettes and ink lines do not crawl.
  private readonly target = new THREE.WebGLRenderTarget(640, 448, { samples: 4 });
  private readonly quad: THREE.Mesh;
  private readonly postScene = new THREE.Scene();
  private readonly postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly uniforms = {
    frame: { value: this.target.texture },
    size: { value: new THREE.Vector2(640, 448) },
    time: { value: 0 },
    focus: { value: 0 },
    danger: { value: 0 },
    interlace: { value: 0 },
  };
  private height = 448;
  aspect = 16 / 9;
  private shown = { width: 1280, height: 720 };

  constructor(readonly canvas: HTMLCanvasElement) {
    THREE.ColorManagement.enabled = false;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setPixelRatio(1);
    // Every lit material samples the shadow maps, on the title screen too, so they must exist from the start.
    for (const atlas of [staticShadows, dynamicShadows]) {
      this.renderer.setRenderTarget(atlas);
      this.renderer.clear();
    }
    this.renderer.setRenderTarget(null);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: post,
      depthTest: false,
    }));
    this.postScene.add(this.quad);
    this.resize();
  }

  setResolution(id: string): void {
    this.height = RESOLUTIONS.find((r) => r.id === id)?.height ?? 448;
    this.resize();
  }

  /** The shape of the picture, and how large it is shown in page pixels. */
  setScreen(aspect: number, width: number, height: number): void {
    this.aspect = aspect;
    this.shown = { width, height };
    this.resize();
  }

  private resize(): void {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(2, this.shown.width);
    const h = Math.max(2, this.shown.height);
    const inner = this.height || Math.round(h * dpr);
    const iw = Math.round(inner * this.aspect);
    this.target.setSize(iw, inner);
    this.uniforms.size.value.set(iw, inner);
    this.renderer.setSize(Math.round(w * dpr), Math.round(h * dpr), false);
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, time: number, grade: Grade): void {
    if (camera.aspect !== this.aspect) {
      camera.aspect = this.aspect;
      camera.updateProjectionMatrix();
    }
    this.uniforms.time.value = time;
    this.uniforms.focus.value = grade.focus;
    this.uniforms.danger.value = grade.danger;
    this.uniforms.interlace.value = grade.interlace ? 1 : 0;
    // Scenes with their own lights draw shadow maps first.
    scene.userData.prepare?.(this.renderer, camera);
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCamera);
  }
}
