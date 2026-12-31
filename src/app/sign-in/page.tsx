import { AuthForm } from "@/components/auth/forms";
import { safeNext } from "@/lib/auth/schemas";

export default async function Page({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { error, next } = await searchParams;
  return <AuthForm mode="signIn" initial={error === "link" ? "auth.badLink" : error === "suspended" ? "auth.suspended" : undefined} next={next ? safeNext(next) : undefined} />;
}
