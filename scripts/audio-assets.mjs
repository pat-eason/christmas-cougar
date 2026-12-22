/**
 * Turns the generated originals in art/audio/ into what the game loads:
 * trimmed, levelled MP3s in public/audio/ and a manifest of what is there.
 *
 *   art/audio/voice/<line>.mp3     a spoken line
 *   art/audio/sfx/<kind>.mp3       an effect; <kind>.split.mp3 holds several takes
 *   art/audio/music/<track>.mp3    looped with a crossfade over its seam
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const IN = join(ROOT, 'art/audio');
const OUT = join(ROOT, 'public/audio');
const TRIM = 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse';

const ffmpeg = (args) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args]);
const measure = (file, filter) => spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-af', filter, '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
const length = (file) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }));
const volume = (file) => {
  const report = measure(file, 'volumedetect');
  return { mean: Number(/mean_volume: (-?[\d.]+)/.exec(report)[1]), peak: Number(/max_volume: (-?[\d.]+)/.exec(report)[1]) };
};
const sources = (group) => (existsSync(join(IN, group)) ? readdirSync(join(IN, group)).filter((f) => /\.(mp3|wav)$/.test(f)).sort() : []);
const encode = (input, output, filter, extra = []) => ffmpeg([...extra, '-i', input, '-af', filter, '-ar', '44100', '-b:a', '128k', output]);

/** The stretches of sound in a file that holds several takes. */
function takes(file) {
  // Quiet and loud recordings alike: "silence" is well below this file's own peak.
  const report = measure(file, `silencedetect=noise=${(volume(file).peak - 26).toFixed(1)}dB:d=0.12`);
  const starts = [...report.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...report.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  const total = length(file);
  const spans = [];
  let from = 0;
  starts.forEach((start, i) => {
    if (start - from > 0.05) spans.push([from, start + 0.05]);
    from = ends[i] ?? total;
  });
  if (total - from > 0.05) spans.push([from, total]);
  return spans.filter(([a, b]) => b - a > 0.15).slice(0, 6);
}

rmSync(OUT, { recursive: true, force: true });
const manifest = { sfx: {}, voice: {}, music: {} };
for (const group of Object.keys(manifest)) mkdirSync(join(OUT, group), { recursive: true });

for (const file of sources('voice')) {
  const name = file.replace(/\.\w+$/, '');
  const input = join(IN, 'voice', file);
  const gain = -18 - volume(input).mean;
  encode(input, join(OUT, 'voice', `${name}.mp3`), `${TRIM},volume=${gain.toFixed(1)}dB,alimiter=limit=0.89:level=false`);
  manifest.voice[name] = `voice/${name}.mp3`;
}

for (const file of sources('sfx')) {
  const [name] = file.split('.');
  const input = join(IN, 'sfx', file);
  const gain = `volume=${(-2 - volume(input).peak).toFixed(1)}dB`;
  // Rooms and weather loop as made; trimming would open a gap at the seam.
  const spans = file.includes('.split.') ? takes(input) : [null];
  manifest.sfx[name] ??= [];
  spans.forEach((span, i) => {
    const out = `sfx/${name}_${manifest.sfx[name].length + 1}.mp3`;
    // Level first, so that trimming cannot mistake a quiet effect for silence.
    const filter = name === 'wind' ? gain : `${gain},${TRIM}`;
    encode(input, join(OUT, out), filter, span ? ['-ss', String(span[0]), '-to', String(span[1])] : []);
    manifest.sfx[name].push(out);
  });
}

for (const file of sources('music')) {
  const name = file.replace(/\.\w+$/, '');
  const input = join(IN, 'music', file);
  const fold = 2;
  const out = `music/${name}.mp3`;
  // Fold the last two seconds over the first two, so the loop has no seam.
  ffmpeg(['-i', input, '-filter_complex',
    `[0]asplit[a][b];[a]atrim=start=${fold},asetpts=PTS-STARTPTS[body];[b]atrim=end=${fold}[head];[body][head]acrossfade=d=${fold},volume=${(-19 - volume(input).mean).toFixed(1)}dB,alimiter=limit=0.89:level=false`,
    '-ar', '44100', '-b:a', '160k', join(OUT, out)]);
  manifest.music[name] = out;
}

writeFileSync(join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(Object.entries(manifest).map(([group, items]) => `${group}: ${Object.keys(items).length}`).join(', '));
