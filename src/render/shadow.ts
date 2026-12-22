/** Soft contact shadows, which do most of the work of grounding a character. */
import * as THREE from 'three';

function softDot(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d')!;
  const fade = g.createRadialGradient(32, 32, 6, 32, 32, 32);
  fade.addColorStop(0, 'rgba(0,0,0,0.62)');
  fade.addColorStop(0.7, 'rgba(0,0,0,0.3)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

let shadowMaterial: THREE.MeshBasicMaterial | null = null;
const plane = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

export function blobShadow(rx: number, rz = rx): THREE.Mesh {
  shadowMaterial ??= new THREE.MeshBasicMaterial({ map: softDot(), transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(plane.clone(), shadowMaterial);
  mesh.scale.set(rx, 1, rz);
  mesh.position.y = 0.014;
  return mesh;
}
