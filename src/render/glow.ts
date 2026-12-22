/** Soft halos round lamps and flames: the bloom consoles faked with a sprite. */
import * as THREE from 'three';

let map: THREE.CanvasTexture | null = null;
const materials = new Map<string, THREE.SpriteMaterial>();

function falloff(): THREE.CanvasTexture {
  if (map) return map;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d')!;
  const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.25, 'rgba(255,255,255,0.5)');
  gradient.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, 64, 64);
  map = new THREE.CanvasTexture(canvas);
  return map;
}

export function halo(color: number, size: number, opacity = 0.34): THREE.Sprite {
  const id = `${color}|${opacity}`;
  let material = materials.get(id);
  if (!material) {
    materials.set(id, (material = new THREE.SpriteMaterial({
      map: falloff(), color, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    })));
  }
  const sprite = new THREE.Sprite(material);
  sprite.scale.setScalar(size);
  return sprite;
}
