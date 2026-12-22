/**
 * Recorded sound: effects, voice lines and music generated with ElevenLabs and
 * listed in public/audio/manifest.json (see scripts/audio-assets.mjs). Anything
 * missing from the list is simply absent here, and the synthesiser covers it.
 */
export interface Manifest {
  sfx?: Record<string, string[]>;
  voice?: Record<string, string>;
  music?: Record<string, string>;
}

export class Samples {
  private sfx = new Map<string, AudioBuffer[]>();
  private voice = new Map<string, AudioBuffer>();
  private music = new Map<string, AudioBuffer>();

  async load(ctx: BaseAudioContext, root = `${import.meta.env.BASE_URL}audio/`): Promise<void> {
    const manifest = await fetch(`${root}manifest.json`)
      .then((r) => (r.ok ? (r.json() as Promise<Manifest>) : null))
      .catch(() => null);
    if (!manifest) return;
    const read = (path: string) =>
      fetch(root + path)
        .then((r) => r.arrayBuffer())
        .then((data) => ctx.decodeAudioData(data))
        .catch(() => null);
    await Promise.all([
      ...Object.entries(manifest.sfx ?? {}).map(async ([name, paths]) => {
        const buffers = (await Promise.all(paths.map(read))).filter((b): b is AudioBuffer => !!b);
        if (buffers.length) this.sfx.set(name, buffers);
      }),
      ...(['voice', 'music'] as const).flatMap((group) =>
        Object.entries(manifest[group] ?? {}).map(async ([name, path]) => {
          const buffer = await read(path);
          if (buffer) this[group].set(name, buffer);
        })),
    ]);
  }

  /** One of the takes of an effect, so footsteps do not sound stamped out. */
  effect(name: string): AudioBuffer | undefined {
    const takes = this.sfx.get(name);
    return takes?.[Math.floor(Math.random() * takes.length)];
  }

  line(name: string): AudioBuffer | undefined {
    return this.voice.get(name);
  }

  track(name: string): AudioBuffer | undefined {
    return this.music.get(name);
  }
}
