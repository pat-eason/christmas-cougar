/**
 * Everything modelled in Blender (art/blender/props.py and characters.py),
 * loaded once at boot. Each model is a list of geometries, one per material:
 * a game texture for props, a colour role for character parts.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface Piece {
  geometry: THREE.BufferGeometry;
  key: string;
}

const FILES = ['props', 'characters'];
const library = new Map<string, Piece[]>();
let loading: Promise<void> | null = null;

async function load(file: string): Promise<void> {
  const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/${file}.glb`);
  for (const node of gltf.scene.children) {
    const pieces: Piece[] = [];
    node.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      pieces.push({ geometry: o.geometry, key: (o.material as THREE.Material).name });
    });
    library.set(node.name, pieces);
  }
}

export function loadModels(): Promise<void> {
  loading ??= Promise.all(FILES.map(load)).then(() => undefined);
  return loading;
}

export function model(name: string): readonly Piece[] {
  const pieces = library.get(name);
  if (!pieces) throw new Error(`No model called "${name}": rebuild the files in public/models`);
  return pieces;
}

export const modelNames = (): string[] => [...library.keys()];
