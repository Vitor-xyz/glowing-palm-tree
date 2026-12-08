export {};

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Response | Promise<Response>): void;
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function muscleGroups(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.map((muscle) => typeof muscle === "string" ? muscle : String((muscle as Record<string, unknown>).group ?? "")).filter(Boolean);
}

function exerciseSummary(item: Record<string, unknown>) {
  const media = (item.media ?? {}) as Record<string, unknown>;
  return {
    id: String(item.id ?? ""),
    name: String(item.name ?? "Exercise"),
    model: typeof item.model === "string" ? item.model : null,
    bodyPart: typeof item.bodyPart === "string" ? item.bodyPart : null,
    target: typeof item.target === "string" ? item.target : null,
    equipment: typeof item.equipment === "string" ? item.equipment : null,
    difficulty: typeof item.difficulty === "string" ? item.difficulty : null,
    thumbnail: httpsUrl(media.poster),
    primaryMuscles: muscleGroups(item.primaryMuscles),
    secondaryMuscles: muscleGroups(item.secondaryMuscles),
  };
}

function httpsUrl(value: unknown) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);

  const apiKey = Deno.env.get("WORKOUTX_API_KEY");
  if (!apiKey) return json({ error: "Exercise demonstrations are not configured yet." }, 503);

  let body: { action?: string; query?: string; id?: string };
  try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }

  const url = new URL("https://api.workoutxapp.com/v2/exercises");
  if (body.action === "search") {
    const query = typeof body.query === "string" ? body.query.trim() : "";
    if (query.length < 2 || query.length > 80) return json({ error: "Enter an exercise name with at least two characters." }, 400);
    url.searchParams.set("name", query);
    url.searchParams.set("limit", "8");
  } else if (body.action === "detail") {
    const id = typeof body.id === "string" ? body.id : "";
    if (!/^ex_[a-z0-9]{4,12}$/i.test(id)) return json({ error: "Select a valid exercise." }, 400);
    url.pathname += "/" + id;
  } else {
    return json({ error: "Choose an exercise search or detail request." }, 400);
  }

  try {
    const response = await fetch(url, { headers: { "X-WorkoutX-Key": apiKey } });
    if (!response.ok) {
      return json({ error: response.status === 401 || response.status === 403
        ? "WorkoutX rejected the API key or access plan."
        : response.status === 429
          ? "The exercise database limit was reached. Please try again later."
          : "The exercise database could not complete the request." }, response.status === 429 ? 429 : response.status === 401 || response.status === 403 ? response.status : 502);
    }
    const data = await response.json();
    if (body.action === "search") {
      const results = Array.isArray(data.results) ? data.results : Array.isArray(data) ? data : [];
      return json(results.map((item: Record<string, unknown>) => exerciseSummary(item)).filter((item: { id: string }) => item.id));
    }
    const item = (data.exercise ?? data.result ?? data) as Record<string, unknown>;
    const media = (item.media ?? {}) as Record<string, unknown>;
    return json({
      ...exerciseSummary(item),
      instructions: Array.isArray(item.instructions) ? item.instructions.filter((step) => typeof step === "string") : [],
      tips: Array.isArray(item.tips) ? item.tips.filter((tip) => typeof tip === "string") : [],
      primaryMuscles: muscleGroups(item.primaryMuscles),
      secondaryMuscles: muscleGroups(item.secondaryMuscles),
      media: { mp4: httpsUrl(media.mp4), poster: httpsUrl(media.poster), expiresAt: typeof media.expiresAt === "string" ? media.expiresAt : null },
    });
  } catch {
    return json({ error: "Could not reach the exercise database. Check your connection and try again." }, 502);
  }
});
