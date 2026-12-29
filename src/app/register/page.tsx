import { AuthForm } from "@/components/auth/forms";
import { safeNext } from "@/lib/auth/schemas";

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <AuthForm mode="register" next={next ? safeNext(next) : undefined} />;
}
