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

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);

  const apiKey = Deno.env.get("USDA_FDC_API_KEY");
  if (!apiKey) return json({ error: "Food lookup is not configured yet." }, 503);

  let body: { action?: string; query?: string; fdcId?: number };
  try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }

  const endpoint = body.action === "detail"
    ? (Number.isInteger(body.fdcId) && Number(body.fdcId) > 0
      ? "food/" + Number(body.fdcId)
      : null)
    : (typeof body.query === "string" && body.query.trim().length >= 2 && body.query.trim().length <= 100
      ? "foods/search"
      : null);
  if (!endpoint) return json({ error: "Enter a food name or select a valid food." }, 400);

  const url = new URL("https://api.nal.usda.gov/fdc/v1/" + endpoint);
  url.searchParams.set("api_key", apiKey);
  const init: RequestInit = body.action === "detail"
    ? { method: "GET" }
    : {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: body.query!.trim(),
        pageSize: 8,
        dataType: ["Foundation", "SR Legacy", "Survey (FNDDS)", "Branded"],
      }),
    };

  try {
    const response = await fetch(url, init);
    if (!response.ok) {
      return json({ error: response.status === 429
        ? "Food database is busy. Please try again later."
        : "Food database could not complete the lookup." }, response.status === 429 ? 429 : 502);
    }
    const data = await response.json();
    if (body.action !== "detail") {
      return json((data.foods ?? []).map((food: Record<string, unknown>) => {
        const nutrients = Array.isArray(food.foodNutrients) ? food.foodNutrients as Record<string, unknown>[] : [];
        const energy = nutrients.find((item) => Number(item.nutrientId) === 1008)
          ?? nutrients.find((item) => String(item.nutrientName ?? "").toLowerCase().includes("energy")
            && String(item.unitName ?? "").toLowerCase() === "kcal");
        return {
          fdcId: food.fdcId,
          description: food.description,
          dataType: food.dataType,
          brandOwner: food.brandOwner ?? null,
          caloriesPer100g: energy ? Number(energy.value) || 0 : null,
        };
      }));
    }

    const branded = String(data.dataType ?? "").toLowerCase() === "branded";
    const portion = Array.isArray(data.foodPortions) ? data.foodPortions[0] : null;
    const defaultServingAmount = branded && Number(data.servingSize) > 0
      ? Number(data.servingSize)
      : Number(portion?.gramWeight) > 0 ? Number(portion.gramWeight) : 100;
    const defaultServingUnit = branded && data.servingSizeUnit
      ? String(data.servingSizeUnit)
      : portion?.portionDescription ? String(portion.portionDescription) : "g";
    const nutrients = (data.foodNutrients ?? []).map((item: Record<string, unknown>) => {
      const nutrient = (item.nutrient ?? {}) as Record<string, unknown>;
      return {
        id: Number(nutrient.id ?? item.nutrientId) || 0,
        name: String(nutrient.name ?? item.nutrientName ?? "Nutrient"),
        unit: String(nutrient.unitName ?? item.unitName ?? ""),
        amount: Number(item.amount ?? item.value) || 0,
      };
    }).filter((item: { amount: number }) => item.amount > 0);
    return json({
      fdcId: data.fdcId,
      description: data.description,
      dataType: data.dataType,
      brandOwner: data.brandOwner ?? null,
      basisAmount: 100,
      servingAmount: defaultServingAmount,
      servingUnit: defaultServingUnit,
      nutrients,
    });
  } catch {
    return json({ error: "Could not reach FoodData Central. Check your connection and try again." }, 502);
  }
});
