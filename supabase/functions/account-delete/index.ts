const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);

  const authorization = request.headers.get("Authorization");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!authorization || !supabaseUrl || !serviceKey) return json({ error: "Account deletion is not configured." }, 503);

  try {
    const identityResponse = await fetch(supabaseUrl + "/auth/v1/user", {
      headers: { apikey: serviceKey, Authorization: authorization },
    });
    if (!identityResponse.ok) return json({ error: "Sign in again before deleting your account." }, 401);
    const identity = await identityResponse.json();
    const userId = typeof identity.id === "string" ? identity.id : "";
    if (!userId) return json({ error: "Could not verify the signed-in account." }, 401);

    const avatarPath = userId + "/avatar";
    await fetch(supabaseUrl + "/storage/v1/object/avatars/" + avatarPath, {
      method: "DELETE",
      headers: { apikey: serviceKey, Authorization: "Bearer " + serviceKey },
    });

    const deleteResponse = await fetch(supabaseUrl + "/auth/v1/admin/users/" + userId, {
      method: "DELETE",
      headers: { apikey: serviceKey, Authorization: "Bearer " + serviceKey },
    });
    if (!deleteResponse.ok) return json({ error: "The account could not be deleted. Please try again or contact support." }, 502);
    return json({ deleted: true });
  } catch {
    return json({ error: "Could not complete the deletion request. Check your connection and try again." }, 502);
  }
});
