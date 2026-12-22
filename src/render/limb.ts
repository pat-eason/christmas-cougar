/** Puts a two-jointed limb on a spot in the world: hands on drawers, feet on beds. */
import * as THREE from 'three';

const root = new THREE.Vector3();
const reach = new THREE.Vector3();
const bend = new THREE.Vector3();
const joint = new THREE.Vector3();
const upperTo = new THREE.Vector3();
const lowerTo = new THREE.Vector3();
const axis = new THREE.Vector3();
const third = new THREE.Vector3();
const scale = new THREE.Vector3();
const parent = new THREE.Quaternion();
const wanted = new THREE.Quaternion();
const from = new THREE.Quaternion();
const matrix = new THREE.Matrix4();

/** The turn that carries axes (y = `along`, x = near `across`) onto the world. */
function frame(along: THREE.Vector3, across: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  const y = along;
  third.copy(across).addScaledVector(y, -across.dot(y));
  if (third.lengthSq() < 1e-6) third.set(y.y, y.z, y.x).addScaledVector(y, -(y.y * y.x + y.z * y.y + y.x * y.z));
  third.normalize();
  const z = new THREE.Vector3().crossVectors(third, y);
  return out.setFromRotationMatrix(matrix.makeBasis(third, y, z));
}

const X = new THREE.Vector3(1, 0, 0);

function turnTo(bone: THREE.Object3D, rest: THREE.Vector3, along: THREE.Vector3, across: THREE.Vector3, k: number, restAcross = X): void {
  frame(along, across, wanted).multiply(frame(rest, restAcross, from).invert());
  bone.parent!.getWorldQuaternion(parent);
  wanted.premultiply(parent.invert());
  bone.quaternion.slerp(wanted, k);
}

export interface LimbBones {
  upper: THREE.Bone;
  lower: THREE.Bone;
  end: THREE.Bone;
}

const restUpper = new THREE.Vector3();
const restLower = new THREE.Vector3();

/**
 * Bends a limb so its end joint meets `target`, all in world space. `pole` is
 * the way the middle joint should point; `fold` is 1 for elbows, which close
 * forwards, and -1 for knees. `k` blends from whatever pose the limb had.
 */
export function placeLimb({ upper, lower, end }: LimbBones, target: THREE.Vector3, pole: THREE.Vector3, fold: 1 | -1, k: number): void {
  if (k <= 0.001) return;
  upper.updateWorldMatrix(true, false);
  root.setFromMatrixPosition(upper.matrixWorld);
  scale.setFromMatrixScale(upper.matrixWorld);
  const size = (scale.x + scale.y + scale.z) / 3;
  restUpper.copy(lower.position);
  restLower.copy(end.position);
  const a = restUpper.length() * size;
  const b = restLower.length() * size;
  reach.subVectors(target, root);
  // Ease into full stretch, so arms never snap straight.
  const most = (a + b) * 0.998;
  let d = Math.max((a + b) * 0.3, reach.length());
  const soft = most * 0.93;
  if (d > soft) d = soft + (most - soft) * (1 - Math.exp(-(d - soft) / (most - soft)));
  reach.normalize();
  bend.copy(pole).addScaledVector(reach, -pole.dot(reach));
  if (bend.lengthSq() < 1e-6) bend.set(0, 0, 1).addScaledVector(reach, -reach.z);
  bend.normalize();
  const cos = THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
  joint.copy(root).addScaledVector(reach, a * cos).addScaledVector(bend, a * Math.sqrt(1 - cos * cos));
  upperTo.subVectors(joint, root).normalize();
  lowerTo.copy(root).addScaledVector(reach, d).sub(joint).normalize();
  // The hinge stays square to the bend, so sleeves and knees never twist.
  axis.crossVectors(upperTo, lowerTo).multiplyScalar(fold);
  if (axis.lengthSq() < 1e-5) axis.crossVectors(bend, reach).multiplyScalar(-fold);
  axis.normalize();
  const hinge = axis.clone();
  const along = lowerTo.clone();
  turnTo(upper, restUpper.normalize(), upperTo.clone(), hinge, k);
  upper.updateWorldMatrix(false, false);
  turnTo(lower, restLower.normalize(), along, hinge, k);
  lower.updateWorldMatrix(false, true);
}

/** Aims a hand or foot: `along` is where `rest` should point, `across` where `restAcross` should. */
export function aim(bone: THREE.Bone, rest: THREE.Vector3, along: THREE.Vector3, restAcross: THREE.Vector3, across: THREE.Vector3, k: number): void {
  if (k <= 0.001) return;
  turnTo(bone, rest, along.clone().normalize(), across, k, restAcross);
  bone.updateWorldMatrix(false, false);
}
