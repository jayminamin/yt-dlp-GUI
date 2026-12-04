import fs from 'node:fs';
import path from 'node:path';

function parseArg(name) {
  const prefix = `--${name}=`;
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length).trim() : '';
}

const rawPlatform = parseArg('platform') || process.platform;
const rawArch = parseArg('arch') || process.arch;

const targetPlatform =
  rawPlatform === 'mac' || rawPlatform === 'darwin'
    ? 'darwin'
    : rawPlatform === 'win' || rawPlatform === 'win32'
      ? 'win32'
      : 'linux';

const assetCandidates =
  targetPlatform === 'win32'
    ? ['yt-dlp.exe']
    : targetPlatform === 'darwin'
      ? ['yt-dlp_macos']
      : rawArch === 'arm64'
        ? ['yt-dlp_linux_aarch64', 'yt-dlp']
        : ['yt-dlp', 'yt-dlp_linux'];

const outFileName = targetPlatform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
const outDir = path.resolve(process.cwd(), 'build-resources', 'bin');
const outPath = path.join(outDir, outFileName);

fs.mkdirSync(outDir, { recursive: true });

// Remove stale binary for another OS if building cross-target locally
const otherFileName = targetPlatform === 'win32' ? 'yt-dlp' : 'yt-dlp.exe';
const otherPath = path.join(outDir, otherFileName);
if (fs.existsSync(otherPath)) {
  fs.unlinkSync(otherPath);
}

if (fs.existsSync(outPath) && fs.statSync(outPath).size > 100_000) {
  console.log(`[prepare-desktop-binaries] Using cached ${outPath}`);
  process.exit(0);
}

let downloaded = false;
let lastError = null;

for (const asset of assetCandidates) {
  const url = `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${asset}`;
  console.log(`[prepare-desktop-binaries] Downloading ${url}...`);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(120000),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} downloading ${asset}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength < 100_000) {
      throw new Error(`Downloaded ${asset} is unexpectedly small (${buf.byteLength} bytes).`);
    }
    const tmpPath = `${outPath}.tmp`;
    fs.writeFileSync(tmpPath, buf);
    if (targetPlatform !== 'win32') {
      fs.chmodSync(tmpPath, 0o755);
    }
    fs.renameSync(tmpPath, outPath);
    console.log(`[prepare-desktop-binaries] Ready: ${outPath} (${buf.byteLength} bytes)`);
    downloaded = true;
    break;
  } catch (err) {
    lastError = err;
    console.warn(`[prepare-desktop-binaries] Failed ${asset}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

if (!downloaded) {
  console.warn(
    `[prepare-desktop-binaries] Warning: could not pre-bundle yt-dlp (${lastError instanceof Error ? lastError.message : 'unknown error'}). App will auto-download yt-dlp on first launch.`,
  );
}
