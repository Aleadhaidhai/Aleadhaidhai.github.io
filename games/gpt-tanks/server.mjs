import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { roles, styles } from './engine.mjs';
const host = '127.0.0.1:8787';
const prompt =
  '你分别操控六辆迷宫坦克。按编号0到5角色为' +
  roles.join('、') +
  '。狂战士近身压制，狙击手拉开距离，数学家找反射角，刺客绕后，生存家避战，指挥官限制领先者。按各自历史指令和击杀变化调整战术，无进展可换目标，避免频繁摇摆。坐标向右向下增大，walls为线段端点，tanks为[编号,x,y,击杀,vx,vy,最近三次指令]，每条指令为[秒数,目标,战术,当时击杀]，events为最近淘汰记录(owner击毁id)，shots为[x,y,vx,vy]，炮弹会反弹。仅返回JSON对象，例如 {"orders":[{"id":0,"target":1,"style":"冲锋"}]}。每辆存活坦克必须恰有一条指令，目标必须是其他存活者，style只能选' +
  styles.join('、');
export async function decide(state, request = fetch) {
  const ids = state.tanks.map((t) => t[0]);
  if (
    ids.length < 2 ||
    ids.length > 6 ||
    ids.some((id) => !Number.isInteger(id) || !roles[id])
  )
    throw Error('state');
  const response = await request('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + process.env.OPENAI_API_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || 'gpt-4.1-mini',
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: JSON.stringify(state) },
      ],
      response_format: { type: 'json_object' },
      max_completion_tokens: 500,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw Error('upstream');
  const { orders } = JSON.parse(
    (await response.json()).choices[0].message.content,
  );
  if (
    orders.length !== ids.length ||
    !ids.every((id) =>
      orders.some(
        (o) =>
          o.id === id &&
          ids.includes(o.target) &&
          o.target !== id &&
          styles.includes(o.style),
      ),
    )
  )
    throw Error('orders');
  return orders.map(({ id, target, style }) => ({ id, target, style }));
}
const files = {
  '/cover.svg': 'image/svg+xml',
  '/pvp.html': 'text/html',
  '/pvp.css': 'text/css',
  '/pvp.mjs': 'text/javascript',
  '/controls.mjs': 'text/javascript',
  '/room.mjs': 'text/javascript',
  '/js/net.js': 'text/javascript',
  '/js/mqtt-ws.js': 'text/javascript',
  '/': 'text/html',
  '/main.mjs': 'text/javascript',
  '/engine.mjs': 'text/javascript',
  '/render.mjs': 'text/javascript',
  '/style.css': 'text/css',
};
let busy = false,
  last = 0;
export const server = createServer(async (req, res) => {
  const finish = (code, data = '', type = 'application/json') => {
    res.writeHead(code, {
      'Content-Type': type + '; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(data);
  };
  if (req.headers.host !== host) return finish(403);
  const path = req.url.split('?')[0];
  if (req.method === 'GET' && Object.hasOwn(files, path)) {
    try {
      return finish(
        200,
        await readFile(
          new URL(
            path === '/'
              ? 'index.html'
              : (path.startsWith('/js/') ? '../../' : '') + path.slice(1),
            import.meta.url,
          ),
        ),
        files[path],
      );
    } catch {
      return finish(404);
    }
  }
  if (req.url !== '/orders' || req.method !== 'POST') return finish(404);
  if (
    req.headers.origin !== 'http://' + host ||
    req.headers['content-type'] !== 'application/json'
  )
    return finish(403);
  if (!process.env.OPENAI_API_KEY) return finish(503);
  if (busy || Date.now() - last < 2500) return finish(429);
  busy = true;
  try {
    let body = '';
    for await (const part of req) {
      body += part;
      if (body.length > 5000) return finish(413);
    }
    last = Date.now();
    finish(200, JSON.stringify(await decide(JSON.parse(body))));
  } catch {
    finish(502);
  } finally {
    busy = false;
  }
});
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  server.listen(8787, '127.0.0.1', () => console.log('http://' + host + '/'));
