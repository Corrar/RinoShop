import type { Metadata } from "next";
import { JobScreen, loadJob } from "@/components/motoboy/job-screen";
import { upper } from "@/components/motoboy/ui";

/** O link anda pelo WhatsApp: a prévia diz a loja, o dia e o valor. Buscador não entra */
export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { job } = await loadJob((await params).code);
  const robots = { index: false, follow: false };
  if (!job) return { title: "Vaga de motoboy", robots };
  const title = `${job.storeName} procura motoboy`;
  const description = `${upper(job.summary.when)}. ${job.summary.pay}.`;
  return { title, description, robots, openGraph: { title, description } };
}

export default async function JobPage({ params }: { params: Promise<{ code: string }> }) {
  return <JobScreen code={(await params).code} at="site" />;
}
