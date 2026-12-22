/** A follow spot, as consoles did them: a cone of lit air and a pool on the ground. */
import * as THREE from 'three';

const HEIGHT = 6.5;

export class Spotlight {
  readonly root = new THREE.Group();
  private readonly strength = { value: 0 };
  private readonly time = { value: 0 };

  constructor() {
    const cone = new THREE.CylinderGeometry(0.16, 0.92, HEIGHT, 40, 1, true);
    cone.translate(0, HEIGHT / 2, 0);
    const air = new THREE.Mesh(cone, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
      uniforms: { strength: this.strength, time: this.time },
      vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); vP = position; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform float strength; uniform float time; varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main() {
  // Only the far side is drawn, so the light hangs behind whoever is in it.
  // Thin at the edges of the cone, so it has none.
  float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.2);
  float down = vP.y / ${HEIGHT.toFixed(1)};
  float dust = 0.86 + 0.14 * sin(vP.y * 5.0 - time * 0.7 + sin(vP.x * 6.0 + time * 0.4) * 1.6);
  gl_FragColor = vec4(vec3(1.0, 0.9, 0.66) * edge * mix(0.16, 0.5, down) * smoothstep(0.0, 0.08, down) * dust * strength, 1.0);
}`,
    }));
    const pool = new THREE.Mesh(new THREE.CircleGeometry(1.5, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4,
      uniforms: { strength: this.strength },
      vertexShader: 'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float strength; varying vec2 vP;
void main() { float d = length(vP); gl_FragColor = vec4(vec3(1.0, 0.9, 0.68) * (0.62 * (1.0 - smoothstep(0.8, 1.02, d)) + 0.1 * (1.0 - smoothstep(0.7, 1.5, d))) * 0.8 * strength, 1.0); }`,
    }));
    pool.position.y = 0.012;
    for (const mesh of [air, pool]) {
      mesh.frustumCulled = false;
      mesh.userData.noShadow = true;
      mesh.renderOrder = 4;
    }
    this.root.add(pool, air);
  }

  update(x: number, strength: number, time: number): void {
    this.root.visible = strength > 0.01;
    this.root.position.x = x;
    this.strength.value = strength;
    this.time.value = time;
  }
}
