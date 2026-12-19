const corsHeaders = {
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400"
};

function cors(origin) {
  const allowed = new Set([
    "https://yeshwanthkothula.github.io",
    "https://jobplus.yeshwanthkothula1.workers.dev"
  ]);
  return {
    ...corsHeaders,
    "Access-Control-Allow-Origin": allowed.has(origin) ? origin : "https://yeshwanthkothula.github.io",
    "Vary": "Origin"
  };
}

function json(data, status = 200, origin = "") {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...cors(origin) }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors(origin) });
    }

    if (url.pathname === "/api/health") {
      try {
        const row = await env.DB.prepare("SELECT 1 AS ok").first();
        return json({ ok: true, service: "Jobplus API", database: row?.ok === 1 ? "connected" : "unavailable" }, 200, origin);
      } catch (error) {
        return json({ ok: false, service: "Jobplus API", database: "not_ready", detail: "D1 binding or schema is not configured yet." }, 503, origin);
      }
    }

    if (url.pathname === "/api/jobs" && request.method === "GET") {
      try {
        const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 100), 1), 250);
        const result = await env.DB.prepare(
          "SELECT id, role, company, location, city, mode, fit, source, url, status, posted_at, updated_at FROM jobs ORDER BY fit DESC, updated_at DESC LIMIT ?"
        ).bind(limit).all();
        return json({ jobs: result.results || [] }, 200, origin);
      } catch (error) {
        return json({ error: "Jobs are not available until the database is configured." }, 503, origin);
      }
    }

    if (url.pathname === "/api/applications" && request.method === "GET") {
      try {
        const result = await env.DB.prepare(
          "SELECT id, job_id, company, role, status, applied_at, updated_at FROM applications ORDER BY updated_at DESC LIMIT 250"
        ).all();
        return json({ applications: result.results || [] }, 200, origin);
      } catch (error) {
        return json({ error: "Applications are not available until the database is configured." }, 503, origin);
      }
    }

    return json({ error: "Not found", path: url.pathname }, 404, origin);
  }
};
