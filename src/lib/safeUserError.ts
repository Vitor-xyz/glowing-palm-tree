export function safeUserError(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : error && typeof error === "object" && "message" in error ? String((error as { message?: unknown }).message ?? "") : "";
  const message = raw.toLowerCase();
  if (message.includes("invalid login credentials")) return "Email or password is incorrect.";
  if (message.includes("email not confirmed")) return "Confirm your email before signing in.";
  if (message.includes("user already registered") || message.includes("already been registered")) return "An account with this email already exists.";
  if (message.includes("too many requests") || message.includes("rate limit") || message.includes("429")) return "Too many attempts. Please wait a moment and try again.";
  if (message.includes("password") && (message.includes("weak") || message.includes("length") || message.includes("characters"))) return "Choose a stronger password and try again.";

  if (
    message.includes("pgrst205") ||
    message.includes("pgrst200") ||
    message.includes("pgrst204") ||
    message.includes("42703") ||
    message.includes("schema cache") ||
    message.includes("could not find the table") ||
    /relation .* does not exist/.test(message) ||
    /table .* does not exist/.test(message) ||
    /column .* does not exist/.test(message)
  ) {
    return "This feature’s Supabase database setup is missing or out of date. Apply its SQL migration in Supabase, then try again.";
  }
  if (
    message.includes("permission denied") ||
    message.includes("row-level security") ||
    message.includes("violates row-level security") ||
    message.includes("rls")
  ) {
    return "Supabase blocked this change. Check that the feature’s table permissions and row security policies are set up.";
  }
  if (
    message.includes("failed to fetch") ||
    message.includes("network request failed") ||
    message.includes("fetch failed") ||
    message.includes("networkerror")
  ) {
    return "Could not reach Supabase. Check your internet connection and try again.";
  }
  if (message.includes("duplicate key") || message.includes("23505")) {
    return "This item already exists.";
  }

  return fallback;
}
