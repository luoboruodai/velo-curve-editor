import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const pages = await (await fetch('http://127.0.0.1:9230/json')).json();
const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
const call = (method, params = {}) => new Promise((resolve) => {
  const n = ++id;
  pending.set(n, resolve);
  ws.send(JSON.stringify({ id: n, method, params }));
});
ws.onmessage = (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    pending.get(message.id)(message);
    pending.delete(message.id);
  }
};
const evaluate = async (expression) => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.result.value;
const waitForOpen = new Promise((resolve) => { ws.onopen = () => resolve(); });
await waitForOpen;
execFileSync('osascript', ['-e', 'tell application "System Events" to tell process "After Effects" to set frontmost to true']);
const results = [];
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
  const fromX = point.x + 52, fromY = point.y + 132;
  const toX = fromX + 35, toY = fromY - 25;
  execFileSync('python3', ['ae/tests/drag_macos.py', String(fromX), String(fromY), String(toX), String(toY)]);
  const state = await evaluate("JSON.parse(document.getElementById('bezierJsonOutput').value).state");
  const dragStart = await evaluate("document.getElementById('curveCanvas').dataset.dragStart");
  results.push({ mode, from: [fromX, fromY], to: [toX, toY], dragStart, state });
}
fs.writeFileSync('private/verification/ae_v003_drag.json', JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
ws.close();
