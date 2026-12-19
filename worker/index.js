const corsHeaders = {
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400"
};

const JOB_FEED = "https://raw.githubusercontent.com/yeshwanthkothula/Jobplus/main/jobs.json";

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

async function syncJobs(env) {
  const response = await fetch(JOB_FEED, { headers: { "Accept": "application/json" } });
  if (!response.ok) throw new Error("Could not read the public Jobplus job feed.");
  const feed = await response.json();
  if (!Array.isArray(feed.jobs)) throw new Error("The job feed format is invalid.");

  const statements = feed.jobs
    .filter(job => job && job.url && job.role && job.company)
    .map(job => {
      const id = String(job.id || job.url);
      const description = [
        job.why ? "Why it matches: " + job.why : "",
        job.watch ? "Things to check: " + job.watch : "",
        job.experience ? "Experience: " + job.experience : "",
        job.posted ? "Posted: " + job.posted : ""
      ].filter(Boolean).join("\n");
      return env.DB.prepare(
        `INSERT INTO jobs (id, role, company, location, city, mode, fit, source, url, description, status, posted_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
         ON CONFLICT(url) DO UPDATE SET
           role = excluded.role,
           company = excluded.company,
           location = excluded.location,
           city = excluded.city,
           mode = excluded.mode,
           fit = excluded.fit,
           source = excluded.source,
           description = excluded.description,
           posted_at = excluded.posted_at,
           updated_at = CURRENT_TIMESTAMP`
      ).bind(
        id, String(job.role), String(job.company), job.location || null,
        job.city || null, job.mode || null, Number(job.fit || 0),
        job.source || "Jobplus feed", String(job.url), description,
        job.status || "Not applied", job.posted || null
      );
    });

  if (statements.length) await env.DB.batch(statements);
  return { imported: statements.length, feedUpdated: feed.updated || null };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors(origin) });
    }

    if (url.pathname === "/api/health" && request.method === "GET") {
      try {
        const row = await env.DB.prepare("SELECT 1 AS ok").first();
        return json({ ok: true, service: "Jobplus API", database: row?.ok === 1 ? "connected" : "unavailable" }, 200, origin);
      } catch {
        return json({ ok: false, service: "Jobplus API", database: "not_ready" }, 503, origin);
      }
    }

    if (url.pathname === "/api/sync-jobs" && request.method === "GET") {
      try {
        const result = await syncJobs(env);
        return json({ ok: true, ...result }, 200, origin);
      } catch (error) {
        return json({ ok: false, error: error.message || "Job sync failed." }, 502, origin);
      }
    }

    if (url.pathname === "/api/jobs" && request.method === "GET") {
      try {
        const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 100), 1), 250);
        const result = await env.DB.prepare(
          "SELECT id, role, company, location, city, mode, fit, source, url, description, status, posted_at, updated_at FROM jobs ORDER BY fit DESC, updated_at DESC LIMIT ?"
        ).bind(limit).all();
        return json({ jobs: result.results || [] }, 200, origin);
      } catch {
        return json({ error: "Jobs are not available yet." }, 503, origin);
      }
    }

    if (url.pathname === "/api/applications" && request.method === "GET") {
      try {
        const result = await env.DB.prepare(
          "SELECT id, job_id, company, role, status, applied_at, updated_at FROM applications ORDER BY updated_at DESC LIMIT 250"
        ).all();
        return json({ applications: result.results || [] }, 200, origin);
      } catch {
        return json({ error: "Applications are not available yet." }, 503, origin);
      }
    }

    if (env.ASSETS) return env.ASSETS.fetch(request);
    return json({ error: "Not found", path: url.pathname }, 404, origin);
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(syncJobs(env));
  }
};
