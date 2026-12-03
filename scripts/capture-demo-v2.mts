import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const APP_URL = process.env.DEMO_APP_URL || 'https://treasuryguard-celo.vercel.app';
const COVER_UPLOAD_PATH =
  'C:\\Users\\Admin\\.gemini\\antigravity\\brain\\2bee8be8-2769-4d09-86de-687c84f6fff7\\browser_sandbox\\uploads\\treasuryguard-v2-cover.png';

const DEMO_DIR = path.resolve(process.cwd(), 'demo');
const TMP_DIR = path.join(DEMO_DIR, 'tmp');

const NARRATION = [
  'TreasuryGuard version 2.0 is a bounded-authority contractor treasury workbench on Celo Mainnet for Minh Nguyen at PixelCraft Studio. On the Payroll and FX Desk, Minh routes global contractor invoices through Textile FX. We settled a live 1.05 USDT to 19,392.09 IDRX conversion on Celo Mainnet and paid our external contractor wallet directly with ERC-8021 attribution.',
  'Under Track 4 Altana Smart Agentic Wallets, every agent transaction runs inside strict onchain KeyStore limits: daily USD tether caps, allowlisted contracts restricted to USDT and the Textile LimitOrderReactor, and a monotonic one-transaction kill switch. Over-cap transfers, unlisted USDC calls, and post-revoke calls revert automatically onchain.',
  'In the Onchain Audit Ledger, TreasuryGuard inspects calldata directly on Forno RPC across all 11 confirmed Celo Mainnet transactions, decoding ERC-8021 attribution code celo_0c1065e6c683 on our Uniswap prep, Altana KeyStore session execution, ERC-8004 minting, and Textile FX corridor swap.',
  'Finally, TreasuryGuard publishes an open ERC-8004 agent manifest at well-known agent dot json for Agent number 10213 alongside a multi-currency Celo x402 API supporting USDT, wBRL, wARS, and cNGN. Safe, auditable cross-border payouts live on Celo Mainnet.',
];

function synthesizeVoice(text: string, outWav: string) {
  const escaped = text.replace(/'/g, "''");
  const psScript = `
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voices = $synth.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Name -like '*Zira*' }
if ($voices) { $synth.SelectVoice($voices[0].VoiceInfo.Name) }
$synth.Rate = 1
$synth.SetOutputToWaveFile('${outWav.replace(/'/g, "''")}')
$synth.Speak('${escaped}')
$synth.Dispose()
`;
  execFileSync('powershell.exe', ['-NoProfile', '-Command', psScript], {
    stdio: 'pipe',
  });
}

function getWavDuration(wavPath: string): number {
  const out = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', wavPath],
    { encoding: 'utf8' },
  ).trim();
  const parsed = Number(out);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 15;
}

async function main() {
  fs.mkdirSync(TMP_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(COVER_UPLOAD_PATH), { recursive: true });

  console.log(`Launching headless Edge against ${APP_URL}...`);
  const browser = await chromium.launch({
    executablePath: EDGE_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu'],
  });

  const consoleErrors: string[] = [];
  const failedRequests: string[] = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Browser logs HTTP 402 as a resource error when testing intentional x402 challenges
        if (!text.includes('status of 402')) {
          consoleErrors.push(text);
        }
      }
    });
    page.on('pageerror', (err) => {
      consoleErrors.push(err.message);
    });
    page.on('response', (res) => {
      const status = res.status();
      const url = res.url();
      // HTTP 402 is intentional on /api/x402/vendor-audit
      if (status >= 400 && !(status === 402 && url.includes('/api/x402/vendor-audit'))) {
        failedRequests.push(`${status} ${url}`);
      }
    });

    // Scene 1: Payroll & FX Desk (Cover Screenshot)
    await page.goto(APP_URL, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);
    const scene1 = path.join(TMP_DIR, 'scene1.png');
    await page.screenshot({ path: scene1, fullPage: false });
    const coverDest = path.join(DEMO_DIR, 'screenshot-dashboard.png');
    fs.copyFileSync(scene1, coverDest);
    fs.copyFileSync(scene1, COVER_UPLOAD_PATH);
    console.log('Captured Scene 1 cover:', coverDest);

    // Scene 2: Altana Guardrails (simulate non-allowlisted USDC call)
    await page.getByRole('button', { name: /Altana Guardrails/i }).click();
    await page.waitForTimeout(400);
    await page.locator('select').first().selectOption('0xcebA9300f2b948710d2653dD7B07f33A8B32118C');
    await page.waitForTimeout(400);
    const scene2 = path.join(TMP_DIR, 'scene2.png');
    await page.screenshot({ path: scene2, fullPage: false });
    console.log('Captured Scene 2 Altana Guardrails');

    // Scene 3: Onchain Audit Ledger + Live RPC Calldata Decode
    await page.getByRole('button', { name: /Onchain Audit Ledger/i }).click();
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: /Decode Calldata/i }).click();
    await page.waitForSelector('text=Trailing Calldata Bytes', { timeout: 15000 });
    await page.waitForTimeout(400);
    const scene3 = path.join(TMP_DIR, 'scene3.png');
    await page.screenshot({ path: scene3, fullPage: false });
    console.log('Captured Scene 3 Onchain Audit Ledger');

    // Scene 4: ERC-8004 & x402 API + Multi-currency HTTP 402 Challenge
    await page.getByRole('button', { name: /ERC-8004 & x402 API/i }).click();
    await page.waitForSelector('text=erc8004-agent-card/v1', { timeout: 15000 });
    await page.getByRole('button', { name: /^ALL$/ }).click();
    await page.waitForSelector('text=HTTP 402 Payment Required', { timeout: 15000 });
    await page.waitForTimeout(400);
    const scene4 = path.join(TMP_DIR, 'scene4.png');
    await page.screenshot({ path: scene4, fullPage: false });
    console.log('Captured Scene 4 ERC-8004 & x402');

    if (consoleErrors.length > 0 || failedRequests.length > 0) {
      throw new Error(
        `Browser audit failed! consoleErrors=${JSON.stringify(consoleErrors)} failedRequests=${JSON.stringify(failedRequests)}`,
      );
    }
  } finally {
    await browser.close();
  }

  // Synthesize TTS and build video segments via ffmpeg
  const segmentPaths: string[] = [];
  for (let i = 0; i < NARRATION.length; i++) {
    const idx = i + 1;
    const imgPath = path.join(TMP_DIR, `scene${idx}.png`);
    const wavPath = path.join(TMP_DIR, `voice${idx}.wav`);
    const segPath = path.join(TMP_DIR, `seg${idx}.mp4`);

    console.log(`Synthesizing voiceover ${idx}/4...`);
    synthesizeVoice(NARRATION[i], wavPath);
    const dur = getWavDuration(wavPath) + 0.8;

    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-loglevel',
        'error',
        '-loop',
        '1',
        '-i',
        imgPath,
        '-i',
        wavPath,
        '-c:v',
        'libx264',
        '-t',
        dur.toFixed(2),
        '-pix_fmt',
        'yuv420p',
        '-vf',
        'scale=1920:1080',
        '-r',
        '30',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-shortest',
        segPath,
      ],
      { stdio: 'pipe' },
    );
    segmentPaths.push(segPath);
  }

  const concatList = path.join(TMP_DIR, 'concat.txt');
  fs.writeFileSync(
    concatList,
    segmentPaths.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n') + '\n',
    'utf8',
  );

  const outMp4 = path.join(DEMO_DIR, 'treasuryguard-demo-v2.mp4');
  execFileSync(
    'ffmpeg',
    ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', concatList, '-c', 'copy', outMp4],
    { stdio: 'pipe' },
  );

  const probe = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration,size:stream=codec_type,width,height', '-of', 'json', outMp4],
    { encoding: 'utf8' },
  );
  console.log('Video verified:', probe);
}

main().catch((err) => {
  console.error('capture-demo-v2 failed:', err);
  process.exit(1);
});
