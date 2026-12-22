/**
 * Poses the game's own cougar frame by frame and writes the meshes out, so the
 * pre-rendered shots star exactly the character and the acting players see.
 * Loaded into the running game by cg.mjs.
 */
const save = (path, body) => fetch(`/__save?path=${encodeURIComponent(path)}`, { method: 'POST', body });
const png = (canvas) => new Promise((done) => canvas.toBlob(done, 'image/png'));
const ease = (t) => t * t * (3 - 2 * t);
const clamp = (t) => Math.max(0, Math.min(1, t));

/** Reads a value off a list of [time, value] keys. */
function key(t, keys) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, b] = keys[i];
    const [t0, a] = keys[i - 1];
    if (t <= t1) return a + (b - a) * ease(clamp((t - t0) / (t1 - t0)));
  }
  return keys[keys.length - 1][1];
}

const stand = (t, extra = {}) => ({ phase: 0, speed: 0, sneaking: false, time: 20 + t, ...extra });
const EYES = { lid: 0.8, low: 0.1, size: 1, dilate: 1, slit: 0.6, gx: 0, gy: 0, browL: 0, browR: 0, tiltL: 0.4, tiltR: 0.4, spiral: 0 };

/** Head and fore paws through the wreath in the logo, claws hooked over its lower edge. `out` 0 is behind it, 1 is hanging out. */
const hang = (t, out, sway = 0) => ({
  k: 1,
  hips: { y: 0.3 + 0.04 * out, z: 0.36 + 0.75 * (1 - out), pitch: 0.62 },
  spine: 0.1, chest: -0.12, roll: sway * 0.05,
  gaze: 0.02 + 0.03 * Math.sin(t * 1.8), look: sway * 0.12, cock: 0.12 + sway * 0.08,
  duck: clamp(1 - out * 2.5), tail: 0.6, lash: 0.4,
  paws: [0, 1, 2, 3].map((leg) => (leg < 2
    ? { y: 0.44, z: -0.24 + 0.7 * (1 - Math.min(1, out)), wide: true, curl: -0.25 }
    : { y: 0, z: 0.45 + 0.75 * (1 - out), curl: 0 })),
});

/** The grin that sells it, and a sidelong smirk with one brow up. */
const GRIN = { lid: 0.86, low: 0.22, size: 1.1, dilate: 1, slit: 0.7, gx: 0, gy: 0, browL: 0.1, browR: 0.25, tiltL: 1, tiltR: 0.95, jaw: 0.34, grin: 1, snarl: 0.35, ears: 0.6, squash: 0.03, tongue: 0.25, cock: 0, spiral: 0 };
const SMIRK = { ...GRIN, lid: 0.66, low: 0.36, gx: 0.75, browR: 1.25, tiltR: -0.1, jaw: 0.12, tongue: 0, squash: -0.02 };
const BLINK = { lid: 0.02, low: 0.7 };
/** Eases through [time, pose] keys, field by field. */
const faces = (t, list) => Object.fromEntries(Object.keys(GRIN).map((f) => [f, key(t, list.map(([at, pose]) => [at, pose[f]]))]));

/** name: seconds, and what the cougar is doing at time t. */
export const SEQUENCES = {
  // Sails across the moon with everything stretched out.
  leap: { seconds: 2.4, drive: (t) => ({ pose: stand(t, { speed: 5 }), mood: { pounce: key(t, [[0, 0.12], [2.4, 0.7]]), light: 0.1 } }) },
  // Stands on the ridge and turns to look at us.
  ridge: { seconds: 3.9, drive: (t) => ({ pose: stand(t), mood: { light: 0.08, watch: t > 1.5 ? { bearing: 0.55, height: 0 } : { bearing: -0.35, height: 0.1 } } }) },
  // Eyes open in the dark; the pupils swell, then find you and narrow.
  eyes: {
    seconds: 2.6,
    drive: (t) => ({ pose: stand(t), mood: { light: 0.05 } }),
    eyes: (t) => ({
      ...EYES,
      lid: key(t, [[0, 0], [0.3, 0], [0.55, 0.3], [0.65, 0.05], [1.0, 0.92], [1.75, 0.92], [1.9, 0.62]]),
      low: key(t, [[1.7, 0], [1.95, 0.38]]),
      dilate: key(t, [[0.9, 1.5], [1.35, 1.55], [1.48, 0.42], [2.0, 0.85]]),
      slit: key(t, [[1.35, 0], [1.55, 0.55], [2.0, 1]]),
      gx: key(t, [[0.9, -0.8], [1.25, -0.8], [1.45, 0]]),
      tiltL: key(t, [[1.7, 0], [1.95, 1.1]]),
      tiltR: key(t, [[1.7, 0], [1.95, 1.1]]),
      size: key(t, [[0.9, 1.08], [1.4, 1.18], [1.9, 1.05]]),
    }),
  },
  // The scream from the rooftop.
  roar: { seconds: 3.9, drive: (t) => ({ pose: stand(t), mood: { light: 0.3, roar: t > 0.55 && t < 3.4 ? 1 : 0 } }) },
  // Bursts out through the O of the logo, bellows, then is very pleased with itself.
  logo: {
    seconds: 4,
    drive: (t) => ({
      pose: stand(t),
      mood: { light: 0.4, act: hang(t, key(t, [[0, 0], [1.66, 0], [1.82, 1.2], [2, 0.93], [2.16, 1]]), Math.sin(t * 2.1) * clamp(t - 2.8)), roar: t > 1.55 && t < 2.7 ? 1 : 0 },
    }),
    face: (t) => (t < 2.72 ? null : faces(t, [[2.72, { ...GRIN, jaw: 1 }], [2.9, GRIN], [3.3, GRIN], [3.38, { ...GRIN, ...BLINK }], [3.54, SMIRK]])),
  },
  // The same cougar at rest, for the title screen: one glance, one smirk, and round again.
  mark: {
    seconds: 3,
    drive: (t) => ({ pose: stand(t), mood: { light: 0.4, act: hang(0, 1, Math.sin(t / 3 * Math.PI * 2)) } }),
    face: (t) => faces(t, [[0, GRIN], [0.9, GRIN], [1.08, SMIRK], [2, SMIRK], [2.1, { ...SMIRK, ...BLINK }], [2.28, GRIN], [3, GRIN]]),
  },
  // The box: out of the fireplace in one bound, a paw the size of your head coming at you.
  coverCat: {
    seconds: 0.1,
    drive: (t) => ({
      pose: stand(t),
      mood: {
        light: 0.3, roar: 1,
        act: {
          k: 1, hips: { y: 0.72, z: 0.55, pitch: 0.12 }, spine: 0.06, chest: 0.02, roll: 0.12, gaze: -0.8, look: 0.16, cock: -0.16, stretch: 0.12, tail: 1.3, lash: 0.7,
          paws: [{ y: 0.7, z: -1.0, wide: true, curl: 1.15 }, { y: 0.74, z: -0.8, wide: true, curl: 1.1 }, { y: 0.4, z: 1.15, wide: true, curl: -0.9 }, { y: 0.3, z: 1.05, wide: true, curl: -0.8 }],
        },
      },
    }),
    tweak: ({ rig }) => {
      rig.get('shoulderL').rotation.z -= 0.5;
      rig.get('shoulderR').rotation.z += 0.8;
      rig.get('wristL').scale.setScalar(1.68);
      rig.get('wristR').scale.setScalar(1.3);
      rig.get('hipL').rotation.z -= 0.35;
      rig.get('hipR').rotation.z += 0.35;
    },
  },
  // The box: legging it, one shoe rescued, one hand out to push the reader aside.
  coverKid: {
    seconds: 0.1, who: 'kid',
    drive: (t) => ({ phase: 0.42, speed: 4.6, sprinting: true, sneaking: false, scared: true, time: 20 + t, wind: 0.8 }),
    act: (V) => ({
      k: 1, hips: 0.52, tilt: -0.3, roll: 0.16, curl: 0.05, twist: 0.35, nod: 0.3, look: -0.2, cock: 0.2, stretch: 0.05,
      hands: {
        L: { at: V(-0.34, 0.74, -0.5), k: 1, along: V(-0.35, 0.75, -0.55), face: V(0.1, 0, -1), pole: V(-1, -0.4, 0.2) },
        R: { at: V(0.62, 0.98, -0.05), k: 1, along: V(0.6, 1, 0), face: V(0, 0, -1), pole: V(1, -0.2, 0.3), grip: true },
      },
      feet: {
        L: { at: V(-0.12, 0.3, -0.5), k: 1, along: V(-0.1, 0.75, -0.65), face: V(0, 0.6, 0.8), pole: V(-0.2, 1, -0.6) },
        R: { at: V(0.12, 0.2, 0.42), k: 1, along: V(0, -1, 0.3), face: V(0, -0.3, -1), pole: V(0.1, 0, -1) },
      },
      face: { eyes: 3, brow: 2, mouth: 'yell', gaze: 0 },
    }),
    hold: 'shoe',
    tweak: ({ rig }) => rig?.get('wristL')?.scale.setScalar(1.5),
  },
  // One raised brow and a lick of the chops.
  lick: {
    seconds: 2.2,
    drive: (t) => ({ pose: stand(t), mood: { light: 0.55, gloat: t > 0.15 } }),
  },
};

export async function bake(name) {
  const [{ CougarModel }, { DEFAULT_COUGAR, DEFAULT_KID }, { KidModel }, THREE] = await Promise.all([
    import('/src/render/cougar-model.ts'), import('/src/cosmetics.ts'), import('/src/render/kid-model.ts'), import('/node_modules/.vite/deps/three.js'),
  ]);
  const sequence = SEQUENCES[name];
  window.__clock.seed(7 + Object.keys(SEQUENCES).indexOf(name));
  const kid = sequence.who === 'kid';
  const model = kid ? new KidModel(DEFAULT_KID, { rim: 0 }) : new CougarModel(DEFAULT_COUGAR, { rim: 0 });
  if (kid) {
    model.setShoes(false);
    model.give('R', sequence.hold ?? null);
  }

  const meshes = [];
  model.root.traverse((o) => {
    if (!o.isMesh) return;
    const mat = o.material;
    // Ink outlines and the blob shadow belong to the game's renderer only.
    if (!mat.uniforms || mat.side === 1) return;
    meshes.push(o);
  });
  /** Blender grows fur by role, not by number, so the model can gain parts freely. */
  const roles = kid ? [] : [[model.jaw, 'jaw'], ...model.pads.map((g) => [g, 'pad']), ...model.paws.flatMap((g) => [[g.flat, 'paw'], [g.wide, 'paw']])];
  const role = (mesh) => roles.find(([g]) => mesh.parent === g)?.[1] ?? (mesh === headMesh ? 'head' : '');
  const headMesh = kid ? null : meshes.filter((m) => m.parent.parent?.name === 'head').sort((a, b) => b.geometry.attributes.position.count - a.geometry.attributes.position.count)
    .find((m) => m.material.uniforms.map.value === meshes.at(-1).material.uniforms.map.value);
  const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };

  const textures = new Map();
  const textureName = async (texture) => {
    const image = texture?.image;
    if (!image?.getContext) return null;
    let name_ = textures.get(texture.uuid);
    if (!name_) {
      name_ = `tex_${textures.size}`;
      textures.set(texture.uuid, name_);
      await save(`cg/${name}/${name_}.png`, await png(image));
    }
    return name_;
  };

  const header = [];
  for (const [i, mesh] of meshes.entries()) {
    const g = mesh.geometry;
    const read = (a) => (a ? Array.from({ length: a.count * a.itemSize }, (_, k) => +a.array[k].toFixed(5)) : null);
    const mat = mesh.material;
    header.push({
      id: i, role: role(mesh), count: g.attributes.position.count,
      index: g.index ? Array.from(g.index.array) : null,
      uv: read(g.attributes.uv), color: read(g.attributes.vcolor),
      texture: await textureName(mat.uniforms.map.value),
      emissive: mat.uniforms.emissive.value,
      decal: !!mat.transparent,
    });
  }

  const count = Math.round(sequence.seconds * 30);
  const stride = header.reduce((n, m) => n + m.count * 3, 0);
  const positions = new Float32Array(stride * count);
  const visible = [];
  let eyeStamp = '';
  const v = model.root.position.clone();
  // Run at 60 frames a second, as in play, and keep every other frame.
  for (let step = -20; step < count * 2; step++) {
    const t = Math.max(0, step) / 60;
    if (kid) {
      model.animate(sequence.drive(t));
      model.act(sequence.act((x, y, z) => new THREE.Vector3(x, y, z)));
    }
    const { pose, mood } = kid ? {} : sequence.drive(t);
    const face = sequence.face?.(t);
    if (face) model.actor.step = () => face;
    else if (!kid) delete model.actor.step;
    if (!kid) model.animate({ ...pose, time: 20 + step / 60 }, mood);
    sequence.tweak?.(model);
    if (sequence.eyes) model.painted.paint(sequence.eyes(t), 0, 20 + t);
    if (step < 0 || step % 2) continue;
    const frame = step / 2;
    model.root.updateMatrixWorld(true);
    let at = frame * stride;
    visible.push(meshes.map((m) => (shown(m) ? 1 : 0)));
    for (const mesh of meshes) {
      mesh.skeleton?.update();
      const n = mesh.geometry.attributes.position.count;
      for (let k = 0; k < n; k++) {
        mesh.getVertexPosition(k, v).applyMatrix4(mesh.matrixWorld);
        positions[at++] = v.x;
        positions[at++] = v.y;
        positions[at++] = v.z;
      }
    }
    const stamp = kid ? 'kid' : model.painted.stamp;
    if (stamp !== eyeStamp) {
      eyeStamp = stamp;
      await save(`cg/${name}/eyes_${String(frame).padStart(4, '0')}.png`, await png(kid ? meshes.find((m) => m.material.transparent).material.uniforms.map.value.image : model.painted.texture.image));
    }
  }
  const decal = meshes.findIndex((m) => kid ? m.material.transparent : m.material.uniforms.map.value === model.painted.texture);
  await save(`cg/${name}/meshes.json`, JSON.stringify({ frames: count, fps: 30, meshes: header, visible, eyeMesh: decal }));
  await save(`cg/${name}/positions.bin`, positions);
  return { frames: count, meshes: meshes.length, vertices: stride / 3 };
}

/** The game's painted textures, for Blender to dress the scenery with. */
export async function textures() {
  const { texture, TEXTURE_KEYS } = await import('/src/render/textures.ts');
  for (const key_ of TEXTURE_KEYS) {
    const image = texture(key_).image;
    if (image?.getContext) await save(`tex/${key_}.png`, await png(image));
  }
  return TEXTURE_KEYS;
}
