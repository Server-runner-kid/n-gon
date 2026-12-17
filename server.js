const express = require('express');
const http = require('http');
const path = require('path');
const { WebSocketServer } = require('ws');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.use(express.static(__dirname));
app.use('/assets', express.static(path.join(__dirname, 'public', 'assets')));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

const server = http.createServer(app);
const wss = new WebSocketServer({
  server,
  path: '/mp-ws',
  maxPayload: 256 * 1024,
});

const peers = new Map(); // peerId -> { ws, id, name, g, lc, n, seenAt, isAlive }
const validId = (id) => typeof id === 'string' && /^[\w-]{1,64}$/.test(id);
const cleanName = (s) => String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 24) || 'player';

let dirDirty = false;

function directoryPayload() {
  const l = [];
  for (const p of peers.values()) {
    l.push([p.id, p.name, p.g ? 1 : 0, p.lc | 0, p.n | 0]);
  }
  return JSON.stringify({ t: 'dir', l });
}

function broadcastDirectory() {
  dirDirty = false;
  if (!peers.size) return;
  const raw = directoryPayload();
  for (const p of peers.values()) {
    if (p.ws.readyState === 1) {
      try { p.ws.send(raw); } catch (e) { }
    }
  }
}

app.get('/mp-health', (req, res) => {
  res.json({ ok: true, peers: peers.size });
});

app.post('/mp-bye', express.text({ type: '*/*', limit: '4kb' }), (req, res) => {
  try {
    const raw = typeof req.body === 'string' ? req.body : '';
    const parsed = raw ? JSON.parse(raw) : null;
    const id = parsed && parsed.id;
    if (validId(id) && peers.has(id)) {
      peers.delete(id);
      broadcastDirectory();
    }
  } catch (e) { }
  res.status(204).end();
});

wss.on('connection', (ws) => {
  ws._mpAlive = true;
  ws._mpId = null;

  ws.on('pong', () => {
    ws._mpAlive = true;
    const p = ws._mpId && peers.get(ws._mpId);
    if (p) p.seenAt = Date.now();
  });

  ws.on('message', (buf) => {
    let d;
    try {
      d = JSON.parse(typeof buf === 'string' ? buf : buf.toString('utf8'));
    } catch (e) {
      return;
    }
    if (!d || typeof d !== 'object') return;
    ws._mpAlive = true;

    if (d.t === 'reg') {
      if (!validId(d.id)) return;
      if (validId(d.prevId) && d.prevId !== d.id && peers.has(d.prevId)) {
        const oldEntry = peers.get(d.prevId);
        if (oldEntry && oldEntry.ws && oldEntry.ws !== ws && oldEntry.ws.readyState === 1) {
          try { oldEntry.ws.close(4002, 'renamed'); } catch (e) { }
        }
        peers.delete(d.prevId);
        dirDirty = true;
      }
      const existing = peers.get(d.id);
      if (existing && existing.ws !== ws && existing.ws.readyState === 1) {
        try { existing.ws.close(4001, 'superseded'); } catch (e) { }
      }
      if (ws._mpId && ws._mpId !== d.id) {
        peers.delete(ws._mpId);
        dirDirty = true;
      }
      ws._mpId = d.id;
      const next = {
        ws,
        id: d.id,
        name: cleanName(d.name),
        g: d.g ? 1 : 0,
        lc: Number.isFinite(d.lc) ? (d.lc | 0) : 0,
        n: Number.isFinite(d.n) ? Math.max(0, d.n | 0) : 0,
        seenAt: Date.now(),
      };
      const prev = existing && existing.ws === ws ? existing : null;
      if (
        !prev ||
        prev.name !== next.name ||
        prev.g !== next.g ||
        prev.lc !== next.lc ||
        prev.n !== next.n
      ) {
        dirDirty = true;
      }
      peers.set(d.id, next);
      try { ws.send(directoryPayload()); } catch (e) { }
      if (dirDirty) broadcastDirectory();
      return;
    }

    if (d.t === 'bye') {
      const tid = validId(d.id) ? d.id : ws._mpId;
      if (tid && peers.has(tid)) {
        peers.delete(tid);
        broadcastDirectory();
      }
      if (tid && tid === ws._mpId) ws._mpId = null;
      return;
    }

    if (!ws._mpId) return;
    const sender = peers.get(ws._mpId);
    if (sender) sender.seenAt = Date.now();

    if (d.t === 'sig' && validId(d.to) && d.data && typeof d.data === 'object') {
      const target = peers.get(d.to);
      if (target && target.ws.readyState === 1) {
        try {
          target.ws.send(JSON.stringify({ t: 'sig', from: ws._mpId, data: d.data }));
        } catch (e) { }
      }
      return;
    }

    if (d.t === 'relay' && d.data !== undefined) {
      const ch = typeof d.ch === 'string' ? d.ch.slice(0, 24) : 'ev';
      const payload = JSON.stringify({ t: 'relay', from: ws._mpId, ch, data: d.data });
      if (validId(d.to)) {
        const target = peers.get(d.to);
        if (target && target.ws.readyState === 1) {
          try { target.ws.send(payload); } catch (e) { }
        }
      } else if (Array.isArray(d.tos)) {
        for (const to of d.tos.slice(0, 16)) {
          if (!validId(to) || to === ws._mpId) continue;
          const target = peers.get(to);
          if (target && target.ws.readyState === 1) {
            try { target.ws.send(payload); } catch (e) { }
          }
        }
      }
    }
  });

  ws.on('close', () => {
    const id = ws._mpId;
    if (id && peers.get(id)?.ws === ws) {
      peers.delete(id);
      broadcastDirectory();
    }
  });

  ws.on('error', () => {});
});

setInterval(() => {
  const nowMs = Date.now();
  for (const [id, p] of peers) {
    if (p.ws.readyState !== 1 || nowMs - p.seenAt > 8500 || !p.ws._mpAlive) {
      try { p.ws.terminate(); } catch (e) { }
      peers.delete(id);
      dirDirty = true;
      continue;
    }
    p.ws._mpAlive = false;
    try { p.ws.ping(); } catch (e) { }
  }
  if (dirDirty || peers.size > 0) broadcastDirectory();
}, 2500).unref();

server.listen(PORT, HOST, () => {
  console.log(`n-gon server listening on http://${HOST}:${PORT}`);
});
