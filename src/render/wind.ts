/** The night's weather: one wind for the whole street, which gusts and drops. */
import * as THREE from 'three';

const HEADING = new THREE.Vector3(0.86, 0.06, 0.5).normalize();

/** The air's velocity in metres a second at a moment. `strength` 1 is a rooftop on Christmas Eve. */
export function breeze(time: number, strength: number, out: THREE.Vector3): THREE.Vector3 {
  if (strength <= 0) return out.set(0, 0, 0);
  // Slow swells with quicker buffets riding on them; it never quite stops.
  const swell = 0.55 + 0.3 * Math.sin(time * 0.7) + 0.2 * Math.sin(time * 1.63 + 1.2);
  const buffet = 0.16 * Math.sin(time * 5.1) + 0.1 * Math.sin(time * 8.7 + 0.6);
  out.copy(HEADING).multiplyScalar(6.5 * strength * Math.max(0.12, swell + buffet));
  out.z += Math.sin(time * 1.1) * 1.4 * strength;
  return out;
}
