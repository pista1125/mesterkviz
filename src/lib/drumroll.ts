/**
 * Dobpergés + cintányér a győztes kihirdetéséhez, Web Audióval előállítva (nincs hangfájl).
 * A hang csak díszítés: ha a böngésző nem engedi (nem volt még kattintás az oldalon),
 * csendben kimarad.
 */
const HITS_PER_SEC = 22;

const createNoise = (ctx: BaseAudioContext, seconds: number): AudioBuffer => {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
};

const noiseHit = (
  ctx: BaseAudioContext, out: AudioNode, noise: AudioBuffer,
  at: number, volume: number, decay: number, type: BiquadFilterType, freq: number
) => {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + decay);
  src.connect(filter).connect(gain).connect(out);
  src.start(at, Math.random() * 0.2, decay);
};

const toneHit = (
  ctx: BaseAudioContext, out: AudioNode,
  at: number, volume: number, decay: number, from: number, to: number
) => {
  const osc = ctx.createOscillator();
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + decay);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + decay);
  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + decay);
};

/** A hangok beütemezése: pergés `start`-tól `end`-ig, `end`-ben cintányér és nagydob */
export const scheduleDrumroll = (ctx: BaseAudioContext, start: number, end: number) => {
  const compressor = ctx.createDynamicsCompressor();
  const master = ctx.createGain();
  master.gain.value = 0.7;
  compressor.connect(master).connect(ctx.destination);

  const noise = createNoise(ctx, 3);
  const hits = Math.floor((end - start) * HITS_PER_SEC);
  for (let i = 0; i < hits; i++) {
    const progress = i / hits;
    const at = start + i / HITS_PER_SEC + Math.random() * 0.006;
    // Halkan indul és egyre erősödik; a két kéz ütése kicsit eltér
    const volume = (0.12 + 0.6 * progress * progress) * (i % 2 ? 0.85 : 1);
    noiseHit(ctx, compressor, noise, at, volume, 0.09, 'bandpass', 2200);
    toneHit(ctx, compressor, at, volume * 0.5, 0.07, 210, 150);
  }

  noiseHit(ctx, compressor, noise, end, 0.9, 2.4, 'highpass', 5000);
  noiseHit(ctx, compressor, noise, end, 0.4, 0.5, 'bandpass', 3000);
  toneHit(ctx, compressor, end, 1, 0.5, 130, 45);
};

/** Lejátszás a megadott késleltetésekkel (mp). Visszatérési érték: leállító függvény. */
export const playDrumroll = (startIn: number, endIn: number): (() => void) => {
  let ctx: AudioContext;
  try {
    ctx = new AudioContext();
  } catch {
    return () => {};
  }
  const createdAt = performance.now();
  let closed = false;
  const stop = () => {
    if (closed) return;
    closed = true;
    ctx.close().catch(() => {});
  };
  ctx.resume()
    .then(() => {
      if (closed) return;
      // Ha a böngésző csak később engedélyezte a hangot, a képhez igazítjuk – vagy kihagyjuk
      const elapsed = (performance.now() - createdAt) / 1000;
      if (elapsed >= startIn) return stop();
      scheduleDrumroll(ctx, ctx.currentTime + startIn - elapsed, ctx.currentTime + endIn - elapsed);
    })
    .catch(() => {});
  return stop;
};
