import { spawnSync } from 'node:child_process';
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, rmdirSync,
} from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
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

function hyperframes(args, options) {
  if (process.platform === 'win32') {
    return run('cmd.exe', ['/d', '/c', 'npx', '--no-install', 'hyperframes', ...args], options);
  }
  return run('npx', ['--no-install', 'hyperframes', ...args], options);
}

function renderScene(scenePath) {
  const scenes = realpathSync(join(root, 'scenes'));
  const scene = realpathSync(resolve(root, scenePath));
  const sceneName = basename(scene);
  if (dirname(scene) !== scenes) {
    throw new Error('--scene must identify a direct child of scenes/');
  }
  const demoAudio = join(scene, 'demo_audio.wav');
  if (sceneName === 'demo_25d_science' && !existsSync(demoAudio)) {
    run('python', [join(root, 'scripts', 'generate_demo_audio.py'), '--out', demoAudio]);
  }
  const html = readFileSync(join(scene, 'index.html'), 'utf8');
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
  mkdirSync(renders, { recursive: true });
  const movie = join(renders, sceneName + '_1920x1080_24fps.mp4');
  const sheet = join(renders, sceneName + '_contact_sheet.png');
  const staging = mkdtempSync(join(renders, '.capture-'));
  const files = {
    capture: join(staging, 'capture.mp4'),
    movie: join(staging, 'video.mp4'),
    sheet: join(staging, 'sheet.png'),
  };
  try {
    const metadata = renderMedia(scene, html, files);
    renameSync(files.movie, movie);
    renameSync(files.sheet, sheet);
    console.log(JSON.stringify({ movie, sheet, ...metadata }, null, 2));
  } finally {
    for (const file of Object.values(files)) rmSync(file, { force: true });
    rmdirSync(staging);
  }
}

function renderMedia(scene, html, { capture, movie, sheet }) {
  hyperframes(['render', '--fps', '24', '--workers', '2', '-o', relative(scene, capture)], { cwd: scene });
  const probe = file => JSON.parse(run('ffprobe', [
    '-v', 'error', '-show_streams', '-show_format', '-of', 'json', file,
  ], { capture: true }));
  const captured = probe(capture);
  const capturedAudio = captured.streams.find(stream => stream.codec_type === 'audio');
  const hasAudio = /<audio\b|data-has-audio\s*=\s*["']true["']/i.test(html) || Boolean(capturedAudio);
  if (hasAudio && !capturedAudio) throw new Error('HyperFrames omitted the authored audio track');
  run('ffmpeg', [
    '-v', 'error', '-y', '-i', capture, '-map', '0:v:0', ...(hasAudio ? ['-map', '0:a:0'] : []),
    '-c:v', 'copy', ...(capturedAudio?.codec_name === 'aac' && capturedAudio.sample_rate === '48000'
      && capturedAudio.channels === 2 ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-ar', '48000', '-ac', '2', '-b:a', '192k']),
    '-movflags', '+faststart', movie,
  ]);
  const media = probe(movie);
  const video = media.streams.find(stream => stream.codec_type === 'video');
  const audio = media.streams.find(stream => stream.codec_type === 'audio');
  if (video?.codec_name !== 'h264' || video.width !== 1920 || video.height !== 1080
    || video.avg_frame_rate !== '24/1') throw new Error('Expected H.264 video at 1920x1080 and 24 fps');
  if (hasAudio && (audio?.codec_name !== 'aac' || audio.sample_rate !== '48000' || audio.channels !== 2
    || audio.channel_layout !== 'stereo')) throw new Error('Expected stereo AAC at 48 kHz');

  const duration = Number(video.duration);
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('Video has no valid duration');
  const frameCount = Math.round(duration * 24);
  const selectedFrames = Array.from({ length: 8 }, (_, index) => Math.floor((index + 0.5) * frameCount / 8));
  const cueFile = join(scene, 'cues.json');
  const frames = new Set();
  if (existsSync(cueFile)) {
    const cues = JSON.parse(readFileSync(cueFile, 'utf8'));
    const times = [...(cues.audioCues ?? []), ...(cues.focusTrack ?? []).map(key => key.t)];
    for (const time of times.filter(Number.isFinite)) {
      frames.add(Math.max(0, Math.min(frameCount - 1, Math.round(time * 24))));
      if (frames.size === 8) break;
    }
  }
  for (const frame of selectedFrames) {
    if (frames.size === 8) break;
    frames.add(frame);
  }
  const select = [...frames].map(frame => 'eq(n,' + frame + ')').join('+');
  run('ffmpeg', [
    '-v', 'error', '-y', '-i', movie,
    '-vf', "select='" + select + "',scale=480:270,tile=4x2:padding=8:margin=8",
    '-frames:v', '1', '-update', '1', sheet,
  ]);
  return {
    duration, video: { codec: video.codec_name, width: video.width, height: video.height,
      fps: video.avg_frame_rate, frames: frameCount },
    audio: audio && { codec: audio.codec_name, sampleRate: Number(audio.sample_rate), layout: audio.channel_layout },
  };
}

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
