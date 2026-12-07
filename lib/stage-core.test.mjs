import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyRackFocus, bindHyperFramesScene, countValue, drawStrokeProgress, hashFrame, mulberry32,
  quantizeTime, revealProgress, sampleTrack, setPivotTransform, updateLineBoil,
} from './stage-core.js';

function element(attributes = {}) {
  return {
    attributes,
    getAttribute: name => attributes[name],
    setAttribute: (name, value) => { attributes[name] = String(value); },
    getTotalLength: () => 80,
  };
}

test('timeline yields identical frames under forward, reverse and shuffled seeking', t => {
  const host = new EventTarget();
  const previousWindow = globalThis.window;
  globalThis.window = host;
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  });

  const pivot = element({ 'data-pivot': '12,31' });
  const boil = element();
  const stroke = element();
  const random = mulberry32(19);
  const jitter = Array.from({ length: 25 }, random);
  const focus = [{ t: 0, value: -25, ease: 'power2.inOut' }, { t: 3, value: 30 }];
  const readFrame = () => [pivot.attributes.transform, boil.attributes.seed, stroke.attributes['stroke-dashoffset']];
  const root = { dataset: {} };
  const timeline = bindHyperFramesScene({
    root, compId: 'demo', duration: 3, fps: 24,
    renderAt(time) {
      const frame = Math.round(quantizeTime(time, 8) * 8);
      setPivotTransform(pivot, { tx: sampleTrack(focus, time), rot: jitter[frame] });
      updateLineBoil(boil, time, 8, [1, 6, 5]);
      drawStrokeProgress(stroke, revealProgress(time, 0.3, 1.2));
    },
  });
  assert.equal(root.dataset.fps, '24');
  assert.equal(host.__timelines.demo, timeline);
  assert.equal(timeline.duration(), 3);
  const times = [0, 0.12, 0.125, 0.4, 0.73, 2.6, 3];
  const expected = times.map(time => { timeline.seek(time); return readFrame(); });
  assert.notDeepEqual(expected[0], expected.at(-1));
  for (const index of [6, 5, 4, 3, 2, 1, 0, 4, 2, 6, 1, 5, 0, 3]) {
    host.dispatchEvent(new CustomEvent('hf-seek', { detail: { time: times[index] } }));
    assert.equal(timeline.totalTime(), times[index]);
    assert.deepEqual(readFrame(), expected[index]);
  }
});

test('8 and 12 fps sampling hold the expected number of 24 fps frames', () => {
  for (const cadence of [8, 12]) {
    for (let frame = 0; frame < 96; frame += 1) {
      assert.equal(quantizeTime(frame / 24, cadence), Math.floor(frame / (24 / cadence)) / cadence);
    }
  }
});

test('rack focus applies deadband before scaling the distance by aperture', () => {
  const layers = [0, 1, 2].map(z => ({ z, deadband: 0.25, blurEl: element() }));
  const values = () => layers.map(layer => Number(layer.blurEl.attributes.stdDeviation));
  applyRackFocus(layers, 1.125, 8);
  assert.deepEqual(values(), [7, 0, 5]);
  applyRackFocus(layers, 2, 4);
  assert.deepEqual(values(), [7, 3, 0]);
});

test('track easing and reveal helpers honor boundaries', () => {
  const midpoint = { linear: 0.5, 'power2.in': 0.25, 'power2.out': 0.75,
    'power2.inOut': 0.5, 'power3.out': 0.875, 'back.out': 1.0876975, step: 0 };
  for (const [ease, value] of Object.entries(midpoint)) {
    const track = [{ t: 1, value: 0, ease }, { t: 3, value: 1 }];
    assert.ok(Math.abs(sampleTrack(track, 2) - value) < 1e-9);
    assert.equal(sampleTrack(track, 3), 1);
    assert.equal(sampleTrack(track, 0), 0);
  }
  assert.equal(countValue(20, 30, 0.5, 1), '25.0');
  assert.equal(countValue(20, 30, 2), '30');
  assert.equal(revealProgress(2, 2, 0), 1);
});

test('frame hash is bounded and independent of seek order and layer', () => {
  const frames = [0, 33, 1000];
  const values = frames.map(frame => hashFrame(2307, 2, frame));
  assert.ok(values.every(value => value >= 0 && value < 1));
  assert.deepEqual(frames.reverse().map(frame => hashFrame(2307, 2, frame)), values.reverse());
  assert.equal(new Set(values).size, 3);
  assert.notEqual(hashFrame(2307, 1, 33), hashFrame(2307, 2, 33));
});

test('seek waits for fonts and the image selected by an async render', async t => {
  const window = globalThis.window = new EventTarget();
  const document = globalThis.document = { fonts: {}, images: [] };
  t.after(() => { delete globalThis.window; delete globalThis.document; });
  const calls = [];
  document.fonts.ready = { then(resolve) { calls.push('fonts'); resolve(); } };
  bindHyperFramesScene({
    root: { dataset: {} }, compId: 'ready', duration: 4, fps: 24,
    async renderAt(time) {
      if (!time) return;
      await Promise.resolve();
      document.images = [{ src: 'card.png', async decode() { calls.push('decode'); } }];
    },
  });
  let ready;
  window.dispatchEvent(new CustomEvent('hf-seek', {
    detail: { time: 1, waitUntil(promise) { ready = promise; } },
  }));
  assert.ok(ready instanceof Promise);
  await ready;
  assert.deepEqual(calls, ['decode', 'fonts']);
});
