/** Renders the soundtrack to cache/score.wav. */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './lib/browser.mjs';
import { CACHE, ROOT, serve } from './lib/server.mjs';

const TRIM = 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse';

/** Trims and levels the generated lines and score into cache/mix/ for the mixer. */
function prepare() {
  const mix = join(CACHE, 'mix');
  rmSync(mix, { recursive: true, force: true });
  mkdirSync(mix, { recursive: true });
  const take = (from, name, filter, level) => {
    const input = join(ROOT, 'art/audio', from);
    if (!existsSync(input)) return console.log('not there yet:', from);
    const report = spawnSync('ffmpeg', ['-hide_banner', '-i', input, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
    const gain = level - Number(/mean_volume: (-?[\d.]+)/.exec(report)[1]);
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', input, '-af',
      `${filter}volume=${gain.toFixed(1)}dB,alimiter=limit=0.89:level=false`, '-ar', '48000', '-ac', '2', join(mix, `${name}.wav`)]);
  };
  for (const name of ['santa', 'others', 'hide', 'sneak', 'cougar', 'title', 'soon']) take(`trailer/${name}.mp3`, name, `${TRIM},`, -15);
  take('voice/cougar.mp3', 'kid', `${TRIM},`, -17);
  editScore(join(mix, 'music.wav'));
}

/**
 * The generated score ran to nearly four minutes, so the trailer's sixty seconds
 * are cut from it. Times are read off its waveform: a swell into near silence and
 * a full-orchestra hit at 107 s, and three stingers from 205.5 s. The stealth
 * loop from the game covers the hide-and-sneak footage.
 */
function editScore(out) {
  const score = join(ROOT, 'art/audio/trailer/music.mp3');
  const stealth = join(ROOT, 'art/audio/music/hunt.mp3');
  if (!existsSync(score) || !existsSync(stealth)) return console.log('no generated score yet');
  // Out of the way from 23.4 s to 37.5 s, then straight back.
  const gap = "if(lt(t,23.4),1,if(lt(t,23.9),(23.9-t)/0.5,if(lt(t,37.4),0,if(lt(t,37.5),(t-37.4)/0.1,1))))";
  const cut = (from, to) => `atrim=${from}:${to},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo`;
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', score, '-i', stealth, '-i', score, '-i', score, '-i', score, '-i', score, '-filter_complex', [
    `[0:a]${cut(89.5, 141.4)},volume='${gap}':eval=frame,volume=-3dB,afade=t=in:d=1.5,afade=t=out:st=51.4:d=0.5[orchestra]`,
    `[1:a]${cut(0, 14.1)},volume=2dB,afade=t=in:d=0.5,afade=t=out:st=13.7:d=0.4,adelay=23500:all=1[sneaking]`,
    `[2:a]${cut(205.04, 206.3)},volume=-2dB,afade=t=in:d=0.2,afade=t=out:st=1.06:d=0.2,adelay=52400:all=1[letters]`,
    // Silence for the held breath, then the big hit again as the cougar bursts out.
    `[3:a]${cut(106.95, 109.35)},volume=-1dB,afade=t=out:st=1.7:d=0.7,adelay=54110:all=1[burst]`,
    `[4:a]${cut(208.64, 211.6)},volume=-2dB,afade=t=in:d=0.05,afade=t=out:st=2.4:d=0.5,adelay=56400:all=1[soon]`,
    `[5:a]${cut(211.9, 212.8)},volume=-2dB,adelay=59160:all=1[wink]`,
    '[orchestra][sneaking][letters][burst][soon][wink]amix=inputs=6:normalize=0:duration=longest,apad,atrim=0:60',
  ].join(';'), '-ar', '48000', out]);
}

export async function sound() {
  prepare();
  const server = await serve();
  const browser = await launch();
  try {
    await browser.goto(server.url + '/');
    await browser.eval(`(async () => {
      const { score } = await import('/trailer/score.js');
      const body = await score();
      await fetch('/__save?path=score_raw.wav', { method: 'POST', body });
    })()`);
    if (browser.errors.length) console.log(browser.errors.join('\n').slice(0, 2000));
  } finally {
    await browser.close();
    await server.close();
  }
  // Broadcast loudness, in two passes so the dynamics survive.
  const raw = join(CACHE, 'score_raw.wav');
  const target = 'loudnorm=I=-14:TP=-1.0:LRA=14';
  const probe = spawnSync('ffmpeg', ['-hide_banner', '-i', raw, '-af', `${target}:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const m = JSON.parse(probe.slice(probe.lastIndexOf('{'), probe.lastIndexOf('}') + 1));
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', raw, '-af',
    `${target}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,afade=t=out:st=59.5:d=0.5`,
    '-ar', '48000', join(CACHE, 'score.wav')]);
  console.log('score: raw', m.input_i, 'LUFS, peak', m.input_tp, 'dB, range', m.input_lra);
}

if (import.meta.filename === process.argv[1]) await sound();
