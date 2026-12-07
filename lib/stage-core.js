const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const eases = {
  linear: p => p,
  'power2.in': p => p ** 2,
  'power2.out': p => 1 - (1 - p) ** 2,
  'power2.inOut': p => p < 0.5 ? 2 * p ** 2 : 1 - 2 * (1 - p) ** 2,
  'power3.out': p => 1 - (1 - p) ** 3,
  'back.out': p => 1 + 2.70158 * (p - 1) ** 3 + 1.70158 * (p - 1) ** 2,
  step: p => Number(p >= 1),
};

// Ascending { t, value, ease? } keyframes. Ease belongs to the segment's starting keyframe.
export function sampleTrack(keyframes, t) {
  const first = keyframes[0];
  if (!first || t <= first.t) return first?.value;
  for (let index = 1; index < keyframes.length; index += 1) {
    const end = keyframes[index];
    if (t >= end.t) continue;
    const start = keyframes[index - 1];
    const ease = eases[start.ease ?? 'linear'];
    const progress = ease((t - start.t) / (end.t - start.t));
    return start.value + (end.value - start.value) * progress;
  }
  return keyframes.at(-1).value;
}

export function quantizeTime(t, fps) {
  const frame = t * fps;
  return Math.floor(frame + 8 * Number.EPSILON * Math.abs(frame)) / fps;
}

export function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

// Numeric layer IDs keep each layer's jitter independent of sampling order.
export function hashFrame(seed, id, frame) {
  const mixed = seed ^ Math.imul(id, 0x85ebca6b) ^ Math.imul(frame, 0xc2b2ae35);
  return mulberry32(mixed)();
}

export function setPivotTransform(el, { tx = 0, ty = 0, rot = 0, sx = 1, sy = 1 }) {
  const [cx, cy] = (el.getAttribute('data-pivot') ?? '0,0').split(',').map(Number);
  el.setAttribute('transform', 'translate(' + (tx + cx) + ' ' + (ty + cy) + ') rotate('
    + rot + ') scale(' + sx + ' ' + sy + ') translate(' + (-cx) + ' ' + (-cy) + ')');
}

export function applyRackFocus(layers, focusZ, aperture) {
  for (const { blurEl, z, deadband = 0 } of layers) {
    blurEl.setAttribute('stdDeviation', Math.max(0, (Math.abs(z - focusZ) - deadband) * aperture));
  }
}

export function updateLineBoil(turbEl, t, fps, frames) {
  const frame = Math.round(quantizeTime(t, fps) * fps);
  turbEl.setAttribute('seed', frames[((frame % frames.length) + frames.length) % frames.length]);
}

export function revealProgress(t, start, dur) {
  return dur <= 0 ? Number(t >= start) : clamp((t - start) / dur, 0, 1);
}

export function drawStrokeProgress(el, progress) {
  const length = el.getTotalLength();
  el.setAttribute('stroke-dasharray', length + ' ' + length);
  el.setAttribute('stroke-dashoffset', length * (1 - clamp(progress, 0, 1)));
}

export function countValue(from, to, progress, decimals = 0) {
  return (from + (to - from) * clamp(progress, 0, 1)).toFixed(decimals);
}

export function bindHyperFramesScene({ root, compId, duration, fps, renderAt }) {
  const decoded = new WeakMap();
  let currentTime = 0;
  const seek = time => {
    currentTime = clamp(time, 0, duration);
    return renderAt(currentTime);
  };
  const timeline = {
    duration: () => duration,
    totalDuration: () => duration,
    paused: () => true,
    pause: () => timeline,
    seek(time) {
      seek(time);
      return timeline;
    },
    totalTime(time) {
      if (time === undefined) return currentTime;
      return timeline.seek(time);
    },
    time(time) {
      if (time === undefined) return currentTime;
      return timeline.seek(time);
    },
  };
  root.dataset.fps = String(fps);
  (window.__timelines ??= {})[compId] = timeline;
  window.addEventListener('hf-seek', event => {
    const result = seek(event.detail.time);
    if (!event.detail.waitUntil) return;
    if (typeof document === 'undefined') {
      if (result?.then) event.detail.waitUntil(result);
      return;
    }
    const ready = () => Promise.all([
      document.fonts?.ready,
      ...Array.from(document.images, image => {
        const src = image.currentSrc || image.src;
        if (!image.decode || !src || decoded.get(image) === src) return;
        return image.decode().then(() => decoded.set(image, src));
      }),
    ]);
    event.detail.waitUntil(result?.then ? result.then(ready) : ready());
  });
  seek(0);
  return timeline;
}
