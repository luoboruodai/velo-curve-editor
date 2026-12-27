import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const scriptDir = import.meta.dirname;
const repoRoot = process.env.VELO_REPO_ROOT
  ? path.resolve(process.env.VELO_REPO_ROOT)
  : path.resolve(scriptDir, '..', '..');
const cdpPort = Number(process.env.VELO_CDP_PORT || 9230);
const aeProcessName = process.env.VELO_AE_PROCESS || 'After Effects';
// macOS reports window position at the top of the title bar; CEP's viewport starts below it.
// Set VELO_AE_TITLEBAR=0 when VELO_AE_BOUNDS already gives the content-area origin.
const titleBarHeight = Number(process.env.VELO_AE_TITLEBAR ?? 28);

if (!Number.isInteger(cdpPort) || cdpPort < 1 || cdpPort > 65535) {
  throw new Error(`Invalid VELO_CDP_PORT "${process.env.VELO_CDP_PORT}".`);
}
if (!Number.isFinite(titleBarHeight)) {
  throw new Error(`Invalid VELO_AE_TITLEBAR "${process.env.VELO_AE_TITLEBAR}".`);
}

function parseBounds(raw, source) {
  const parts = String(raw).split(',').map((value) => Number(value.trim()));
  if ((parts.length !== 2 && parts.length !== 4) || parts.some((value) => !Number.isFinite(value))) {
    throw new Error(`Invalid ${source} window bounds "${raw}" — expected "x,y" or "x,y,width,height".`);
  }
  return {
    x: parts[0],
    y: parts[1],
    width: parts.length === 4 ? parts[2] : null,
    height: parts.length === 4 ? parts[3] : null,
  };
}

function getWindowBounds() {
  if (process.env.VELO_AE_BOUNDS) {
    return parseBounds(process.env.VELO_AE_BOUNDS, 'VELO_AE_BOUNDS');
  }
  const script = `tell application "System Events" to tell process "${aeProcessName}" to get {position, size} of front window`;
  try {
    const output = execFileSync('osascript', ['-e', script], { encoding: 'utf8' }).trim();
    return parseBounds(output, 'System Events');
  } catch (error) {
    throw new Error(
      `Could not read "${aeProcessName}" window bounds (${error.message}). ` +
      'Grant Accessibility permission to your terminal, or set VELO_AE_BOUNDS="x,y,width,height".'
    );
  }
}

const response = await fetch(`http://127.0.0.1:${cdpPort}/json`);
if (!response.ok) {
  throw new Error(`CDP endpoint http://127.0.0.1:${cdpPort}/json returned HTTP ${response.status}.`);
}
const pages = (await response.json()).filter((entry) => entry && entry.webSocketDebuggerUrl);
const target = pages.find((entry) => /velo/i.test(entry.url || '') || /velo/i.test(entry.title || '')) || pages[0];
if (!target) {
  throw new Error(`No debuggable CEP panel found on port ${cdpPort}. Enable CEP remote debugging on port ${cdpPort}.`);
}

const ws = new WebSocket(target.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
const call = (method, params = {}) => new Promise((resolve, reject) => {
  const n = ++id;
  pending.set(n, { resolve, reject });
  ws.send(JSON.stringify({ id: n, method, params }));
});
ws.onmessage = (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(`CDP error: ${message.error.message || JSON.stringify(message.error)}`));
    else resolve(message);
  }
};
ws.onerror = (event) => {
  const error = new Error(`CDP WebSocket error: ${event.message || 'connection failed'}`);
  for (const { reject } of pending.values()) reject(error);
  pending.clear();
};
const evaluate = async (expression) => {
  const reply = await call('Runtime.evaluate', { expression, returnByValue: true });
  if (reply.result && reply.result.exceptionDetails) {
    throw new Error(`Panel evaluation failed: ${reply.result.exceptionDetails.text}`);
  }
  return reply.result && reply.result.result ? reply.result.result.value : undefined;
};

await new Promise((resolve, reject) => {
  ws.onopen = () => resolve();
  ws.onerror = (event) => reject(new Error(`CDP WebSocket connection failed: ${event.message || target.webSocketDebuggerUrl}`));
});

const dragScript = path.join(repoRoot, 'ae', 'tests', 'drag_macos.py');
const outDir = path.join(repoRoot, 'private', 'verification');
const outFile = path.join(outDir, 'ae_v003_drag.json');
const results = [];

try {
  execFileSync('osascript', ['-e', `tell application "System Events" to tell process "${aeProcessName}" to set frontmost to true`]);
  const bounds = getWindowBounds();
  const originX = bounds.x;
  const originY = bounds.y + titleBarHeight;

  for (const mode of ['bezier', 'speed', 'elastic', 'bounce']) {
    const point = await evaluate(`(()=>{
      document.querySelector('.mode-btn[data-mode="${mode === 'speed' ? 'bezier' : mode}"]').click();
      ${mode === 'speed' ? "document.querySelector('.view-btn[data-view=\"speed\"]').click();" : "document.querySelector('.view-btn[data-view=\"value\"]').click();"}
      document.getElementById('resetBtn').click();
      const s=JSON.parse(document.getElementById('bezierJsonOutput').value).state,c=document.getElementById('curveCanvas'),r=c.getBoundingClientRect(),values=VeloModel.sample(s,257).values;
      let lo=Math.min(...values,0,1),hi=Math.max(...values,0,1);
      if('${mode}'==='speed'){const speeds=VeloModel.sample(s,257).speeds;lo=Math.min(...speeds,0);hi=Math.max(...speeds,0);}
      const pad=(hi-lo)*.08;lo-=pad;hi+=pad;
      let x,y;
      if('${mode}'==='bezier'){x=r.left+16+s.x1*(r.width-32);y=r.top+16+(1-(s.y1-lo)/(hi-lo))*(r.height-32);}
      else if('${mode}'==='speed'){x=r.left+16+s.x1*(r.width-32);y=r.top+16+(1-((s.y1/s.x1)-lo)/(hi-lo))*(r.height-32);}
      else if('${mode}'==='elastic'){x=r.left+16+(0.5/s.frequency)*(r.width-32);y=r.top+16+(1-((1-s.elastic_gain)-lo)/(hi-lo))*(r.height-32);}
      else{x=r.left+16+s.bounce_period*(s.restitution+1)*0.5*(r.width-32);y=r.top+16+(1-((1-s.restitution*s.restitution)-lo)/(hi-lo))*(r.height-32);}
      return {x,y};
    })()`);
    const fromX = originX + point.x;
    const fromY = originY + point.y;
    const toX = fromX + 35;
    const toY = fromY - 25;
    execFileSync('python3', [dragScript, String(fromX), String(fromY), String(toX), String(toY)]);
    const state = await evaluate("JSON.parse(document.getElementById('bezierJsonOutput').value).state");
    const dragStart = await evaluate("document.getElementById('curveCanvas').dataset.dragStart");
    results.push({
      mode,
      from: [fromX, fromY],
      to: [toX, toY],
      window: { ...bounds, titleBarHeight, originX, originY },
      dragStart,
      state,
    });
  }
} finally {
  ws.close();
}

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
