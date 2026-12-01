import assert from 'node:assert/strict';
import {
  existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  buildContactSheetFilter,
  cleanupStagingDir,
  isMainModule,
  resolvePythonBin,
  validateProbedMedia,
  validateScenePath,
  withStagingDir,
} from './render_scene.mjs';

function makeTempWorkspace(t) {
  const base = mkdtempSync(join(tmpdir(), 'quickanim-render-test-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const scenesRoot = join(base, 'scenes');
  mkdirSync(scenesRoot, { recursive: true });
  return { base, scenesRoot };
}

test('importing render_scene.mjs does not trigger CLI entrypoint', t => {
  const { base } = makeTempWorkspace(t);
  const renderUrl = new URL('./render_scene.mjs', import.meta.url);
  const renderPath = fileURLToPath(renderUrl);
  const testPath = fileURLToPath(new URL('./render_scene.test.mjs', import.meta.url));
  assert.equal(isMainModule(renderUrl.href, ''), false);
  assert.equal(isMainModule(renderUrl.href, testPath), false);
  assert.equal(isMainModule(renderUrl.href, renderPath), true);

  if (process.platform === 'win32') {
    const toggledCase = renderPath
      .replace(/^([A-Za-z]):/, (_, drive) => `${drive.toLowerCase()}:`)
      .replace('GitHub', 'github');
    assert.equal(isMainModule(renderUrl.href, toggledCase, 'win32'), true);
  }
  const mixedUrl = pathToFileURL(join(base, 'RenderScene.mjs')).href;
  assert.equal(isMainModule(mixedUrl, join(base, 'renderscene.mjs'), 'win32'), true);
  assert.equal(isMainModule(mixedUrl, join(base, 'renderscene.mjs'), 'linux'), false);
});

test('validateScenePath accepts direct child scene dirs and rejects missing, nested, file, or traversal paths', t => {
  const { base, scenesRoot } = makeTempWorkspace(t);
  const demoDir = join(scenesRoot, 'demo_scene');
  const nestedDir = join(demoDir, 'nested');
  const outsideDir = join(base, 'outside_scene');
  const siblingPrefixDir = join(base, 'scenes-evil', 'demo_scene');
  const sceneFile = join(scenesRoot, 'not_a_dir.txt');
  mkdirSync(nestedDir, { recursive: true });
  mkdirSync(outsideDir, { recursive: true });
  mkdirSync(siblingPrefixDir, { recursive: true });
  writeFileSync(sceneFile, 'placeholder', 'utf8');

  const byRelative = validateScenePath('scenes/demo_scene', scenesRoot);
  assert.equal(byRelative.scene, realpathSync(demoDir));
  assert.equal(byRelative.sceneName, 'demo_scene');

  const byAbsolute = validateScenePath(demoDir, scenesRoot);
  assert.equal(byAbsolute.scene, realpathSync(demoDir));
  assert.equal(byAbsolute.sceneName, 'demo_scene');

  assert.throws(() => validateScenePath('scenes/missing_scene', scenesRoot), /does not exist/i);
  assert.throws(() => validateScenePath('scenes/demo_scene/nested', scenesRoot), /nested subdirectory/i);
  assert.throws(() => validateScenePath(nestedDir, scenesRoot), /nested subdirectory/i);
  assert.throws(() => validateScenePath('../outside_scene', scenesRoot), /stay inside scenes/i);
  assert.throws(() => validateScenePath('scenes/../outside_scene', scenesRoot), /stay inside scenes/i);
  assert.throws(() => validateScenePath(outsideDir, scenesRoot), /stay inside scenes/i);
  assert.throws(() => validateScenePath(siblingPrefixDir, scenesRoot), /stay inside scenes/i);
  assert.throws(() => validateScenePath('scenes', scenesRoot), /direct child/i);
  assert.throws(() => validateScenePath('scenes/not_a_dir.txt', scenesRoot), /directory/i);
  assert.throws(() => validateScenePath('   ', scenesRoot), /non-empty/i);
  assert.throws(() => validateScenePath('scenes/demo_scene', join(base, 'no_scenes')), /Scenes root/i);

  const linkRepo = join(base, 'link_repo');
  const realRepo = join(base, 'real_repo');
  const realScenes = join(realRepo, 'scenes');
  const realDemo = join(realScenes, 'demo_scene');
  mkdirSync(realDemo, { recursive: true });
  symlinkSync(realRepo, linkRepo, process.platform === 'win32' ? 'junction' : 'dir');
  const linkedScenes = join(linkRepo, 'scenes');
  const canonicalResolved = validateScenePath(realpathSync(realDemo), linkedScenes);
  assert.equal(canonicalResolved.scene, realpathSync(realDemo));
  assert.equal(canonicalResolved.sceneName, 'demo_scene');

  const escapeLink = join(realScenes, 'escape_scene');
  symlinkSync(outsideDir, escapeLink, process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => validateScenePath('scenes/escape_scene', realScenes), /stay inside scenes/i);
});

test('resolvePythonBin respects QUICKANIM_PYTHON override and probes cross-platform fallbacks', () => {
  assert.equal(
    resolvePythonBin({ env: { QUICKANIM_PYTHON: '  /opt/venv/bin/python3  ' }, probe: () => false }),
    '/opt/venv/bin/python3',
  );

  const posixOrder = [];
  assert.equal(
    resolvePythonBin({
      env: { QUICKANIM_PYTHON: '   ' },
      platform: 'linux',
      probe: bin => {
        posixOrder.push(bin);
        return bin === 'python';
      },
    }),
    'python',
  );
  assert.deepEqual(posixOrder, ['python3', 'python']);

  const winOrder = [];
  assert.equal(
    resolvePythonBin({
      env: {},
      platform: 'win32',
      probe: bin => {
        winOrder.push(bin);
        return bin === 'python3';
      },
    }),
    'python3',
  );
  assert.deepEqual(winOrder, ['python', 'python3']);

  assert.throws(
    () => resolvePythonBin({ env: {}, platform: 'darwin', probe: () => false }),
    /Python 3 executable not found/,
  );
});

test('buildContactSheetFilter handles short clips, standard clips, and invalid frame counts', () => {
  assert.equal(
    buildContactSheetFilter(1),
    "select='eq(n,0)',scale=480:270,tile=1x1:padding=8:margin=8",
  );
  assert.equal(
    buildContactSheetFilter(3),
    "select='eq(n,0)+eq(n,1)+eq(n,2)',scale=480:270,tile=3x1:padding=8:margin=8",
  );
  assert.equal(
    buildContactSheetFilter(4),
    "select='eq(n,0)+eq(n,1)+eq(n,2)+eq(n,3)',scale=480:270,tile=4x1:padding=8:margin=8",
  );
  assert.equal(
    buildContactSheetFilter(5),
    "select='eq(n,0)+eq(n,1)+eq(n,2)+eq(n,3)+eq(n,4)',scale=480:270,tile=3x2:padding=8:margin=8",
  );
  assert.equal(
    buildContactSheetFilter(7),
    "select='eq(n,0)+eq(n,1)+eq(n,2)+eq(n,3)+eq(n,4)+eq(n,5)+eq(n,6)',scale=480:270,tile=4x2:padding=8:margin=8",
  );
  assert.equal(
    buildContactSheetFilter(96),
    "select='eq(n,6)+eq(n,18)+eq(n,30)+eq(n,42)+eq(n,54)+eq(n,66)+eq(n,78)+eq(n,90)',scale=480:270,tile=4x2:padding=8:margin=8",
  );

  for (const invalid of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '8', null]) {
    assert.throws(() => buildContactSheetFilter(invalid), /positive integer/i);
  }
});

test('validateProbedMedia accepts compliant streams and rejects invalid video, audio, or duration', () => {
  const validVideo = {
    codec_type: 'video',
    codec_name: 'h264',
    width: 1920,
    height: 1080,
    avg_frame_rate: '24/1',
    duration: '4.000000',
  };
  const validAudio = {
    codec_type: 'audio',
    codec_name: 'aac',
    sample_rate: '48000',
    channels: 2,
    channel_layout: 'stereo',
  };

  assert.deepEqual(
    validateProbedMedia({ streams: [validVideo, validAudio] }, { hasAudio: true }),
    {
      duration: 4,
      video: { codec: 'h264', width: 1920, height: 1080, fps: '24/1', frames: 96 },
      audio: { codec: 'aac', sampleRate: 48000, layout: 'stereo' },
    },
  );

  const silent = validateProbedMedia(
    { streams: [{ ...validVideo, duration: undefined }], format: { duration: '0.25' } },
    { hasAudio: false },
  );
  assert.equal(silent.duration, 0.25);
  assert.equal(silent.video.frames, 6);
  assert.equal(silent.audio, undefined);

  const naStreamDuration = validateProbedMedia(
    { streams: [{ ...validVideo, duration: 'N/A', nb_frames: '96' }], format: { duration: '4.000000' } },
    { hasAudio: false },
  );
  assert.equal(naStreamDuration.duration, 4);
  assert.equal(naStreamDuration.video.frames, 96);

  const blankStreamDuration = validateProbedMedia(
    { streams: [{ ...validVideo, duration: '   ' }], format: { duration: '0.5' } },
    { hasAudio: false },
  );
  assert.equal(blankStreamDuration.duration, 0.5);
  assert.equal(blankStreamDuration.video.frames, 12);

  assert.throws(
    () => validateProbedMedia({ streams: [{ ...validVideo, codec_name: 'vp9' }] }),
    /H\.264/,
  );
  assert.throws(
    () => validateProbedMedia({ streams: [{ ...validVideo, width: 1280, height: 720 }] }),
    /1920x1080/,
  );
  assert.throws(
    () => validateProbedMedia({ streams: [{ ...validVideo, avg_frame_rate: '30/1' }] }),
    /24 fps/,
  );
  assert.throws(
    () => validateProbedMedia({ streams: [{ ...validVideo, avg_frame_rate: '24000/1001' }] }),
    /24 fps/,
  );
  assert.throws(
    () => validateProbedMedia({ streams: [validVideo] }, { hasAudio: true }),
    /stereo AAC/,
  );
  assert.throws(
    () => validateProbedMedia({ streams: [validVideo, { ...validAudio, sample_rate: '44100' }] }, { hasAudio: true }),
    /stereo AAC/,
  );
  assert.throws(
    () => validateProbedMedia({ streams: [validVideo, { ...validAudio, channel_layout: 'mono', channels: 1 }] }, { hasAudio: true }),
    /stereo AAC/,
  );
  assert.throws(
    () => validateProbedMedia({ streams: [{ ...validVideo, duration: '0' }] }),
    /valid duration/,
  );
});

test('staging cleanup removes nested leftover files and preserves the primary render error', t => {
  const { base } = makeTempWorkspace(t);
  const rendersDir = join(base, 'renders');

  let succeededStaging;
  const output = withStagingDir(rendersDir, staging => {
    succeededStaging = staging;
    mkdirSync(join(staging, 'extra_sub'), { recursive: true });
    writeFileSync(join(staging, 'extra_sub', 'leftover.tmp'), 'temp', 'utf8');
    writeFileSync(join(staging, 'capture.mp4.part'), 'partial', 'utf8');
    return 'ok';
  });
  assert.equal(output, 'ok');
  assert.equal(existsSync(succeededStaging), false);

  let failedStaging;
  assert.throws(
    () => withStagingDir(rendersDir, staging => {
      failedStaging = staging;
      mkdirSync(join(staging, 'nested'), { recursive: true });
      writeFileSync(join(staging, 'nested', 'orphan.bin'), 'bytes', 'utf8');
      throw new Error('primary render failure');
    }),
    /primary render failure/,
  );
  assert.equal(existsSync(failedStaging), false);

  assert.doesNotThrow(() => cleanupStagingDir(failedStaging));
});
