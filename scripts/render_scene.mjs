import { spawnSync } from 'node:child_process';
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, statSync,
} from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

function run(bin, args, { cwd = root, capture = false } = {}) {
  const result = spawnSync(bin, args, {
    cwd, encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    if (result.stdout) console.error(result.stdout.trim());
    throw new Error(bin + ' exited with ' + (result.status ?? result.signal));
  }
  return result.stdout;
}

function defaultPythonProbe(bin) {
  const result = spawnSync(bin, ['--version'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (result.error || result.status !== 0) return false;
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
  return /^Python\s+3\./i.test(output);
}

export function resolvePythonBin({
  env = process.env,
  platform = process.platform,
  probe = defaultPythonProbe,
} = {}) {
  const override = env?.QUICKANIM_PYTHON?.trim();
  if (override) return override;
  const candidates = platform === 'win32' ? ['python', 'python3'] : ['python3', 'python'];
  for (const candidate of candidates) {
    if (probe(candidate)) return candidate;
  }
  throw new Error('Python 3 executable not found; install python3/python or set QUICKANIM_PYTHON');
}

function classifyChildRelation(parentDir, childPath) {
  const rel = relative(parentDir, childPath);
  if (!rel || rel === '.') return 'self';
  if (rel === '..' || rel.startsWith('..' + sep) || (sep !== '/' && rel.startsWith('../')) || isAbsolute(rel)) {
    return 'outside';
  }
  if (rel.includes(sep) || (sep !== '/' && rel.includes('/'))) return 'nested';
  return 'direct';
}

export function validateScenePath(scenePath, scenesRoot = join(root, 'scenes')) {
  if (typeof scenePath !== 'string' || !scenePath.trim()) {
    throw new Error('--scene must be a non-empty path under scenes/');
  }
  const resolvedScenesRoot = resolve(scenesRoot);
  if (!existsSync(resolvedScenesRoot) || !statSync(resolvedScenesRoot).isDirectory()) {
    throw new Error('Scenes root directory does not exist: ' + scenesRoot);
  }
  const realScenesRoot = realpathSync(resolvedScenesRoot);
  const candidate = resolve(dirname(resolvedScenesRoot), scenePath);
  if (!existsSync(candidate)) {
    const relations = [
      classifyChildRelation(resolvedScenesRoot, candidate),
      classifyChildRelation(realScenesRoot, candidate),
    ];
    if (relations.includes('direct')) {
      throw new Error('Scene directory does not exist: ' + scenePath);
    }
    if (relations.includes('nested')) {
      throw new Error('--scene must identify a direct child of scenes/, not a nested subdirectory');
    }
    throw new Error('--scene must stay inside scenes/ and identify a direct child directory');
  }
  const realScene = realpathSync(candidate);
  const realRelation = classifyChildRelation(realScenesRoot, realScene);
  if (realRelation === 'outside' || realRelation === 'self') {
    throw new Error('--scene must stay inside scenes/ and identify a direct child directory');
  }
  if (realRelation === 'nested') {
    throw new Error('--scene must identify a direct child of scenes/, not a nested subdirectory');
  }
  if (!statSync(realScene).isDirectory()) {
    throw new Error('--scene must identify a directory under scenes/');
  }
  return { scene: realScene, sceneName: basename(realScene) };
}

export function buildContactSheetFilter(frameCount) {
  if (typeof frameCount !== 'number' || !Number.isInteger(frameCount) || frameCount < 1) {
    throw new Error('frameCount must be a positive integer');
  }
  const sampleCount = Math.min(8, frameCount);
  const selectedFrames = Array.from(
    { length: sampleCount },
    (_, index) => Math.floor((index + 0.5) * frameCount / sampleCount),
  );
  const select = [...new Set(selectedFrames)].map(frame => 'eq(n,' + frame + ')').join('+');
  const rows = sampleCount <= 4 ? 1 : 2;
  const cols = Math.ceil(sampleCount / rows);
  return `select='${select}',scale=480:270,tile=${cols}x${rows}:padding=8:margin=8`;
}

function parseFrameRate(rate) {
  if (typeof rate === 'number') return Number.isFinite(rate) ? rate : NaN;
  if (typeof rate !== 'string' || !rate.trim()) return NaN;
  const parts = rate.trim().split('/');
  if (parts.length === 1) return Number(parts[0]);
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    return Number.isFinite(num) && Number.isFinite(den) && den > 0 ? num / den : NaN;
  }
  return NaN;
}

function parsePositiveDuration(value) {
  if (value === null || value === undefined) return NaN;
  if (typeof value === 'string' && !value.trim()) return NaN;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : NaN;
}

export function validateProbedMedia(media, { hasAudio = false } = {}) {
  const streams = Array.isArray(media?.streams) ? media.streams : [];
  const video = streams.find(stream => stream?.codec_type === 'video');
  const audio = streams.find(stream => stream?.codec_type === 'audio');
  if (
    video?.codec_name !== 'h264'
    || video.width !== 1920
    || video.height !== 1080
    || parseFrameRate(video.avg_frame_rate) !== 24
  ) {
    throw new Error('Expected H.264 video at 1920x1080 and 24 fps');
  }
  if (
    hasAudio
    && (
      audio?.codec_name !== 'aac'
      || Number(audio.sample_rate) !== 48000
      || audio.channels !== 2
      || audio.channel_layout !== 'stereo'
    )
  ) {
    throw new Error('Expected stereo AAC at 48 kHz');
  }

  const streamDuration = parsePositiveDuration(video.duration);
  const duration = Number.isFinite(streamDuration)
    ? streamDuration
    : parsePositiveDuration(media?.format?.duration);
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error('Video has no valid duration');
  }
  const parsedFrames = Number(video.nb_frames);
  const frameCount = Number.isInteger(parsedFrames) && parsedFrames > 0
    ? parsedFrames
    : Math.max(1, Math.round(duration * 24));
  return {
    duration,
    video: {
      codec: video.codec_name,
      width: video.width,
      height: video.height,
      fps: video.avg_frame_rate,
      frames: frameCount,
    },
    audio: audio
      ? { codec: audio.codec_name, sampleRate: Number(audio.sample_rate), layout: audio.channel_layout }
      : undefined,
  };
}

export function cleanupStagingDir(stagingDir) {
  rmSync(stagingDir, { recursive: true, force: true });
}

export function withStagingDir(parentDir, callback) {
  mkdirSync(parentDir, { recursive: true });
  const staging = mkdtempSync(join(parentDir, '.capture-'));
  try {
    return callback(staging);
  } finally {
    cleanupStagingDir(staging);
  }
}

function normalizeModulePath(filePath, platform = process.platform) {
  return platform === 'win32' ? filePath.toLowerCase() : filePath;
}

export function isMainModule(
  metaUrl = import.meta.url,
  argv1 = process.argv[1],
  platform = process.platform,
) {
  if (!argv1) return false;
  const metaPath = fileURLToPath(metaUrl);
  const realpath = realpathSync.native ?? realpathSync;
  try {
    return (
      normalizeModulePath(realpath(argv1), platform)
      === normalizeModulePath(realpath(metaPath), platform)
    );
  } catch {
    return (
      normalizeModulePath(resolve(argv1), platform)
      === normalizeModulePath(resolve(metaPath), platform)
    );
  }
}

function hyperframes(args, options) {
  if (process.platform === 'win32') {
    return run('cmd.exe', ['/d', '/c', 'npx', '--no-install', 'hyperframes', ...args], options);
  }
  return run('npx', ['--no-install', 'hyperframes', ...args], options);
}

export function renderScene(scenePath) {
  const { scene, sceneName } = validateScenePath(scenePath, join(root, 'scenes'));
  const indexPath = join(scene, 'index.html');
  if (!existsSync(indexPath)) {
    throw new Error('Scene is missing index.html: ' + indexPath);
  }
  const demoAudio = join(scene, 'demo_audio.wav');
  if (sceneName === 'demo_25d_science' && !existsSync(demoAudio)) {
    run(resolvePythonBin(), [join(root, 'scripts', 'generate_demo_audio.py'), '--out', demoAudio]);
  }
  const html = readFileSync(indexPath, 'utf8');
  if (html.includes('../../lib/stage-core.js')) {
    // HyperFrames serves index.html at URL /, so the import resolves to /lib/.
    mkdirSync(join(scene, 'lib'), { recursive: true });
    copyFileSync(join(root, 'lib', 'stage-core.js'), join(scene, 'lib', 'stage-core.js'));
  }

  const report = JSON.parse(hyperframes(['check', '--json'], { cwd: scene, capture: true }));
  if (!report.ok || report.browserSkipped !== false) {
    console.error(JSON.stringify(report, null, 2));
    throw new Error('HyperFrames check did not pass in the browser');
  }
  console.log(JSON.stringify({
    check: 'passed', browserSkipped: report.browserSkipped,
    errors: Object.values(report).reduce((total, result) => total + (result?.errorCount ?? 0), 0),
    warnings: Object.values(report).reduce((total, result) => total + (result?.warningCount ?? 0), 0),
    report: report.saved?.report,
  }));

  const renders = join(root, 'renders');
  const movie = join(renders, sceneName + '_1920x1080_24fps.mp4');
  const sheet = join(renders, sceneName + '_contact_sheet.png');
  withStagingDir(renders, staging => {
    const files = {
      capture: join(staging, 'capture.mp4'),
      movie: join(staging, 'video.mp4'),
      sheet: join(staging, 'sheet.png'),
    };
    const metadata = renderMedia(scene, html, files);
    renameSync(files.movie, movie);
    renameSync(files.sheet, sheet);
    console.log(JSON.stringify({ movie, sheet, ...metadata }, null, 2));
  });
}

function renderMedia(scene, html, { capture, movie, sheet }) {
  hyperframes(['render', '--fps', '24', '--workers', '2', '-o', relative(scene, capture)], { cwd: scene });
  const probe = file => JSON.parse(run('ffprobe', [
    '-v', 'error', '-show_streams', '-show_format', '-of', 'json', file,
  ], { capture: true }));
  const captured = probe(capture);
  const capturedStreams = Array.isArray(captured?.streams) ? captured.streams : [];
  const capturedAudio = capturedStreams.find(stream => stream?.codec_type === 'audio');
  const hasAudio = /<audio\b|data-has-audio\s*=\s*["']true["']/i.test(html) || Boolean(capturedAudio);
  if (hasAudio && !capturedAudio) throw new Error('HyperFrames omitted the authored audio track');
  const copyAudio = capturedAudio?.codec_name === 'aac'
    && Number(capturedAudio.sample_rate) === 48000
    && capturedAudio.channels === 2
    && capturedAudio.channel_layout === 'stereo';
  const audioArgs = hasAudio
    ? (copyAudio ? ['-map', '0:a:0', '-c:a', 'copy'] : ['-map', '0:a:0', '-c:a', 'aac', '-ar', '48000', '-ac', '2', '-b:a', '192k'])
    : [];
  run('ffmpeg', [
    '-v', 'error', '-y', '-i', capture, '-map', '0:v:0', '-c:v', 'copy', ...audioArgs,
    '-movflags', '+faststart', movie,
  ]);
  const metadata = validateProbedMedia(probe(movie), { hasAudio });
  const filter = buildContactSheetFilter(metadata.video.frames);
  run('ffmpeg', [
    '-v', 'error', '-y', '-i', movie,
    '-vf', filter,
    '-frames:v', '1', '-update', '1', sheet,
  ]);
  return metadata;
}

if (isMainModule()) {
  try {
    const args = process.argv.slice(2);
    if (args.length && (args.length !== 2 || args[0] !== '--scene')) {
      throw new Error('Usage: node scripts/render_scene.mjs [--scene scenes/<scene_name>]');
    }
    renderScene(args[1] ?? 'scenes/demo_25d_science');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
