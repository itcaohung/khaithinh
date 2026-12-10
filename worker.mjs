const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" };

function corsHeaders(origin) {
  return {
    "access-control-allow-origin": origin || "*",
    "access-control-allow-methods": "GET,PUT,POST,OPTIONS",
    "access-control-allow-headers": "content-type,x-admin-password",
    "access-control-max-age": "86400",
  };
}

function json(body, status = 200, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...JSON_HEADERS, ...corsHeaders(origin) },
  });
}

function unauthorized(origin) {
  return json({ ok: false, error: "Sai mật khẩu quản trị" }, 401, origin);
}

const MAX_VERSIONS = 40;

async function readState(env) {
  return {
    overrides: (await env.PRICES.get("overrides", "json")) || {},
    hidden: (await env.PRICES.get("hidden", "json")) || [],
    names: (await env.PRICES.get("names", "json")) || {},
    orders: (await env.PRICES.get("orders", "json")) || {},
    group_names: (await env.PRICES.get("group_names", "json")) || {},
    group_layout: (await env.PRICES.get("group_layout", "json")) || null,
    cover: (await env.PRICES.get("cover", "json")) || null,
  };
}

async function writeState(env, state) {
  await Promise.all([
    env.PRICES.put("overrides", JSON.stringify(state.overrides || {})),
    env.PRICES.put("hidden", JSON.stringify(state.hidden || [])),
    env.PRICES.put("names", JSON.stringify(state.names || {})),
    env.PRICES.put("orders", JSON.stringify(state.orders || {})),
    env.PRICES.put("group_names", JSON.stringify(state.group_names || {})),
    env.PRICES.put("group_layout", JSON.stringify(state.group_layout || null)),
    env.PRICES.put("cover", JSON.stringify(state.cover || null)),
  ]);
}

async function readVersions(env) {
  return (await env.PRICES.get("versions", "json")) || [];
}

async function pushVersion(env, snapshot, desc) {
  const versions = await readVersions(env);
  versions.unshift({
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    at: new Date().toISOString(),
    desc: desc || "",
    snapshot,
  });
  const trimmed = versions.slice(0, MAX_VERSIONS);
  await env.PRICES.put("versions", JSON.stringify(trimmed));
  return trimmed;
}

// ---------- Leads (form "Liên hệ hợp tác" trên trang chủ) ----------
const LEAD_TYPES = ["retail", "agent", "store", "horeca", "brand", "other"];
const LEAD_INTERESTS = ["fruits", "organic", "bakery", "drinks", "pantry", "home"];
const LEAD_MAX_BODY = 8 * 1024;

function clean(v, max, multiline) {
  let s = String(v == null ? "" : v).replace(/\r\n?/g, "\n");
  s = multiline
    ? s.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").replace(/\n{3,}/g, "\n\n")
    : s.replace(/[\u0000-\u001f\u007f]/g, " ");
  return s.trim().slice(0, max);
}

// Khóa sắp xếp giảm dần theo thời gian: KV list trả theo thứ tự từ điển tăng dần,
// nên dùng (MAX - now) để yêu cầu mới nhất nằm đầu danh sách.
function leadKey(now) {
  return "lead:" + String(9999999999999 - now).padStart(13, "0") + "-" + Math.random().toString(36).slice(2, 8);
}

async function handleLead(request, env, origin) {
  const len = Number(request.headers.get("content-length") || 0);
  if (len > LEAD_MAX_BODY) return json({ ok: false, error: "too_large" }, 413, origin);

  let body;
  try {
    const text = await request.text();
    if (text.length > LEAD_MAX_BODY) return json({ ok: false, error: "too_large" }, 413, origin);
    body = JSON.parse(text);
  } catch (e) {
    return json({ ok: false, error: "bad_json" }, 400, origin);
  }

  // Honeypot: bot điền vào ô ẩn -> giả vờ thành công, không lưu.
  if (clean(body.website, 200)) return json({ ok: true }, 200, origin);

  const lead = {
    name: clean(body.name, 100),
    phone: clean(body.phone, 30),
    email: clean(body.email, 120),
    company: clean(body.company, 150),
    type: clean(body.type, 20),
    region: clean(body.region, 80),
    interests: Array.isArray(body.interests)
      ? body.interests.map((x) => clean(x, 20)).filter((x) => LEAD_INTERESTS.includes(x))
      : [],
    message: clean(body.message, 2000, true),
    lang: body.lang === "en" ? "en" : "vi",
  };

  const errors = [];
  if (lead.name.length < 2) errors.push("name");
  const digits = lead.phone.replace(/\D/g, "");
  if (digits.length < 9 || digits.length > 15 || !/^[+\d\s().-]+$/.test(lead.phone)) errors.push("phone");
  if (lead.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)) errors.push("email");
  if (!LEAD_TYPES.includes(lead.type)) errors.push("type");
  if (errors.length) return json({ ok: false, error: "invalid", fields: errors }, 400, origin);

  // Giới hạn đơn giản: mỗi IP 1 lần / 60 giây (TTL tối thiểu của KV là 60s).
  const ip = request.headers.get("cf-connecting-ip") || "";
  if (ip) {
    const rlKey = "rl:lead:" + ip;
    if (await env.PRICES.get(rlKey)) return json({ ok: false, error: "rate_limited" }, 429, origin);
    await env.PRICES.put(rlKey, "1", { expirationTtl: 60 });
  }

  const now = Date.now();
  const key = leadKey(now);
  await env.PRICES.put(key, JSON.stringify({ id: key.slice(5), at: new Date(now).toISOString(), ...lead }));
  return json({ ok: true }, 200, origin);
}

async function listLeads(env) {
  const res = await env.PRICES.list({ prefix: "lead:", limit: 200 });
  const values = await Promise.all(res.keys.map((k) => env.PRICES.get(k.name, "json")));
  return values.filter(Boolean);
}

// ---------- Thẻ chia sẻ (Open Graph) ----------
// HTML ghi og:image / og:url / twitter:image dạng tương đối ("/assets/og-image.jpg").
// Zalo, Facebook cần URL tuyệt đối -> đổi theo domain đang truy cập, nên chạy đúng trên mọi domain.
// Cần run_worker_first cho "/" và "/catalogue*" trong wrangler.toml để worker xử lý các trang này.
const ABS_META_SELECTOR = 'meta[property="og:image"], meta[property="og:url"], meta[name="twitter:image"]';

function withAbsoluteMeta(res, url) {
  const type = res.headers.get("content-type") || "";
  if (!type.includes("text/html") || typeof HTMLRewriter === "undefined") return res;
  return new HTMLRewriter()
    .on(ABS_META_SELECTOR, {
      element(el) {
        const v = el.getAttribute("content");
        if (v && v.startsWith("/")) el.setAttribute("content", url.origin + v);
      },
    })
    .transform(res);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const origin = request.headers.get("origin");

    // CORS preflight
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    // ---------- Price overrides (KV-backed) ----------
    if (path === "/api/auth/verify" && request.method === "GET") {
      if (request.headers.get("x-admin-password") !== env.ADMIN_PASSWORD) {
        return unauthorized(origin);
      }
      return json({ ok: true });
    }

    if (path === "/api/prices" && request.method === "GET") {
      try {
        const state = await readState(env);
        const versions = await readVersions(env);
        return json({ ok: true, ...state, versions }, 200, origin);
      } catch (e) {
        return json({ ok: false, error: String(e) }, 500, origin);
      }
    }

    // ---------- Publish full staged state (with changelog snapshot) ----------
    if (path === "/api/publish" && request.method === "PUT") {
      if (request.headers.get("x-admin-password") !== env.ADMIN_PASSWORD) {
        return unauthorized(origin);
      }
      try {
        const body = await request.json();
        const next = {
          overrides: body.overrides || {},
          hidden: body.hidden || [],
          names: body.names || {},
          orders: body.orders || {},
          group_names: body.group_names || {},
          group_layout: body.group_layout || null,
          cover: body.cover || null,
        };
        const prev = await readState(env);
        await pushVersion(env, prev, body.desc);
        await writeState(env, next);
        const versions = await readVersions(env);
        return json({ ok: true, overrides: next.overrides, hidden: next.hidden, names: next.names, orders: next.orders, group_names: next.group_names, group_layout: next.group_layout, cover: next.cover, versions }, 200, origin);
      } catch (e) {
        return json({ ok: false, error: String(e) }, 500, origin);
      }
    }

    // ---------- History ----------
    if (path === "/api/history" && request.method === "GET") {
      if (request.headers.get("x-admin-password") !== env.ADMIN_PASSWORD) {
        return unauthorized(origin);
      }
      try {
        const versions = await readVersions(env);
        return json({ ok: true, versions }, 200, origin);
      } catch (e) {
        return json({ ok: false, error: String(e) }, 500, origin);
      }
    }

    // ---------- Restore a version ----------
    if (path === "/api/restore" && request.method === "POST") {
      if (request.headers.get("x-admin-password") !== env.ADMIN_PASSWORD) {
        return unauthorized(origin);
      }
      try {
        const body = await request.json();
        const versions = await readVersions(env);
        const ver = versions.find((v) => v.id === body.id);
        if (!ver) {
          return json({ ok: false, error: "Không tìm thấy phiên bản" }, 404, origin);
        }
        const prev = await readState(env);
        await pushVersion(env, prev, "Khôi phục: " + (ver.desc || "bản " + ver.id));
        await writeState(env, ver.snapshot);
        const nextVersions = await readVersions(env);
        const state = await readState(env);
        return json({ ok: true, ...state, versions: nextVersions }, 200, origin);
      } catch (e) {
        return json({ ok: false, error: String(e) }, 500, origin);
      }
    }


    // ---------- Leads ----------
    if (path === "/api/lead" && request.method === "POST") {
      try {
        return await handleLead(request, env, origin);
      } catch (e) {
        return json({ ok: false, error: "server_error" }, 500, origin);
      }
    }

    if (path === "/api/leads" && request.method === "GET") {
      if (request.headers.get("x-admin-password") !== env.ADMIN_PASSWORD) {
        return unauthorized(origin);
      }
      try {
        return json({ ok: true, leads: await listLeads(env) }, 200, origin);
      } catch (e) {
        return json({ ok: false, error: String(e) }, 500, origin);
      }
    }

    // ---------- Static assets (everything else) ----------
    const res = await env.ASSETS.fetch(request);
    return withAbsoluteMeta(res, url);
  },
};
