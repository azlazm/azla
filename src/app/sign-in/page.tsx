import { AuthForm } from "@/components/auth/forms";

export default async function Page({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return <AuthForm mode="signIn" initial={error === "link" ? "auth.badLink" : undefined} />;
}
