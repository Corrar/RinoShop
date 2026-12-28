import type { Metadata } from "next";
import { AgendaScreen } from "@/components/site/agenda/agenda-screen";
import { getCurrentUser } from "@/lib/auth";
import { readMyView } from "@/lib/my-agenda";
import { myAgenda } from "@/lib/my-agenda-server";
import { siteUrl } from "@/lib/site";

export const metadata: Metadata = { title: "Minha agenda", robots: { index: false, follow: false } };

/** Os horários que a pessoa marcou: os da conta vêm daqui; os feitos sem conta, do aparelho (useAgenda) */
export default async function AgendaPage({ searchParams }: PageProps<"/agenda">) {
  const [sp, user] = await Promise.all([searchParams, getCurrentUser()]);
  const own = user ? await myAgenda(user.id) : [];
  return <AgendaScreen own={own} signedIn={user !== null} view={readMyView(sp.ver)} nowIso={new Date().toISOString()} site={siteUrl()} />;
}
