import { notFound } from "next/navigation";
import { ComingSoon } from "@/components/pages";
import { upcoming, type Upcoming } from "@/lib/features";

export const dynamicParams = false;
export const generateStaticParams = () => upcoming.map((feature) => ({ feature }));

export default async function Page({ params }: { params: Promise<{ feature: string }> }) {
  const { feature } = await params;
  if (!upcoming.includes(feature as Upcoming)) notFound();
  return <ComingSoon feature={feature as Upcoming} />;
}
