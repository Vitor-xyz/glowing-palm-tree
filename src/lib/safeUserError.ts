export function safeUserError(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : error && typeof error === "object" && "message" in error ? String((error as { message?: unknown }).message ?? "") : "";
  const message = raw.toLowerCase();
  if (message.includes("invalid login credentials")) return "Email or password is incorrect.";
  if (message.includes("email not confirmed")) return "Confirm your email before signing in.";
  if (message.includes("user already registered") || message.includes("already been registered")) return "An account with this email already exists.";
  if (message.includes("too many requests") || message.includes("rate limit") || message.includes("429")) return "Too many attempts. Please wait a moment and try again.";
  if (message.includes("password") && (message.includes("weak") || message.includes("length") || message.includes("characters"))) return "Choose a stronger password and try again.";
  return fallback;
}
