import type { Metadata } from "next";
import { JobScreen } from "@/components/motoboy/job-screen";
import { PLACES } from "@/lib/courier/places";
import { requireRider } from "@/lib/courier/app-access";

export const metadata: Metadata = { title: "Vaga" };

export default async function RiderJobPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  await requireRider(PLACES.app.job(code));
  return <JobScreen code={code} at="app" />;
}
