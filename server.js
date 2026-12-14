const http = require("http"), fs = require("fs"), path = require("path");
const page = fs.readFileSync(path.join(__dirname, "public", "index.html"));
const docs = new Map(); // path -> {data, at}
const ROOM = /^rooms\/[A-Z0-9]{5}$/, PLAYER = /^rooms\/[A-Z0-9]{5}\/players\/[a-z0-9]{8,40}$/, PLAYERS = /^rooms\/[A-Z0-9]{5}\/players$/;
const TTL = 6 * 3600e3, MAX = 5000;
setInterval(() => { for (const [k, v] of docs) if (Date.now() - v.at > TTL) docs.delete(k); }, 600e3).unref();

function send(res, code, body) {
  res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}
http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/api") {
    const p = url.searchParams.get("path") || "";
    if (req.method === "GET") {
      if (PLAYERS.test(p)) {
        const list = [];
        for (const [k, v] of docs) if (k.startsWith(p + "/")) list.push({ id: k.slice(p.length + 1), data: v.data });
        return send(res, 200, { list });
      }
      if (!ROOM.test(p) && !PLAYER.test(p)) return send(res, 400, {});
      const d = docs.get(p);
      if (d) d.at = Date.now();
      return send(res, 200, { data: d ? d.data : null });
    }
    if ((req.method !== "PUT" && req.method !== "PATCH") || (!ROOM.test(p) && !PLAYER.test(p))) return send(res, 400, {});
    let raw = "";
    req.on("data", c => { raw += c; if (raw.length > 8000) req.destroy(); });
    req.on("end", () => {
      let body;
      try { body = JSON.parse(raw); } catch { return send(res, 400, {}); }
      if (!body || typeof body !== "object" || Array.isArray(body)) return send(res, 400, {});
      const old = docs.get(p);
      if (req.method === "PATCH" && !old) return send(res, 404, {});
      if (!old && docs.size >= MAX) return send(res, 503, {});
      docs.set(p, { data: req.method === "PATCH" ? { ...old.data, ...body } : body, at: Date.now() });
      send(res, 200, {});
    });
    return;
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(page);
}).listen(process.env.PORT || 3000);
