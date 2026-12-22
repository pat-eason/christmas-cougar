/**
 * Loaded before the game. Time stands still until the director asks for the
 * next frame, so every captured frame is exactly 1/60 s after the last.
 */
(() => {
  const realTimeout = window.setTimeout.bind(window);
  let now = 1000;
  let frames = [];
  let timers = [];
  let virtualTimers = false;
  let seed = 1;

  performance.now = () => now;
  window.requestAnimationFrame = (cb) => frames.push(cb);
  window.setTimeout = (cb, ms = 0, ...args) => {
    if (!virtualTimers) return realTimeout(cb, ms, ...args);
    timers.push({ at: now + ms, run: () => cb(...args) });
    return 0;
  };
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const animations = new WeakMap();
  window.__clock = {
    seed: (n) => { seed = n; },
    virtualTimers: (on) => { virtualTimers = on; if (!on) timers = []; },
    frame() {
      now += 1000 / 60;
      const due = timers.filter((t) => t.at <= now);
      timers = timers.filter((t) => t.at > now);
      due.forEach((t) => t.run());
      const list = frames;
      frames = [];
      list.forEach((cb) => cb(now));
      // Interface animations follow the same clock.
      for (const a of document.getAnimations()) {
        if (!animations.has(a)) { animations.set(a, now); a.pause(); }
        a.currentTime = now - animations.get(a);
      }
    },
  };

  localStorage.setItem('christmas-cougar', JSON.stringify({
    kid: {}, cougar: {},
    settings: { resolution: '1080', screen: '16:9', sensitivity: 1, invertY: false, volume: 0.7, interlace: false, look: 2 },
  }));
})();
