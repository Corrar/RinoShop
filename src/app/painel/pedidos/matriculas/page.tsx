import type { Metadata } from "next";
import { EnrollmentsBoard } from "@/components/painel/enrollments/board";
import { deskTab } from "@/components/painel/enrollments/desk";
import { shortRules } from "@/components/painel/lessons/rules";
import { OrdersHeader } from "@/components/painel/orders-tabs";
import { requireMerchant } from "@/lib/auth";
import { getLessonRules } from "@/lib/lesson-rules-server";
import { countNewOrders } from "@/lib/orders";
import { enrollmentBoard } from "@/lib/queries/enrollment-board";
import { countNewQuotes } from "@/lib/quotes";
import { siteUrl } from "@/lib/site";
import { storeZone } from "@/lib/store-zone";

export const metadata: Metadata = { title: "Matrículas" };

export default async function PainelMatriculasPage({ searchParams }: PageProps<"/painel/pedidos/matriculas">) {
  const { store } = await requireMerchant();
  // o aviso de matrícula nova abre direto nela (?matricula=<id>)
  const { matricula } = await searchParams;
  const tz = storeZone(store.state);
  const [board, newCount, newQuotes, rules] = await Promise.all([enrollmentBoard(store.id, tz), countNewOrders(store.id), countNewQuotes(store.id), getLessonRules(store.id)]);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
      {/* quem abriu este endereço vê a aba, mesmo sem curso ainda */}
      <OrdersHeader active="matriculas" newCount={newCount} newQuotes={newQuotes} enrollments={board.enrollments.filter((e) => deskTab(e) === "novas").length} />
      <EnrollmentsBoard
        {...board}
        slug={store.slug}
        storeName={store.name}
        origin={siteUrl()}
        tz={tz}
        renderedAt={new Date().getTime()}
        openId={typeof matricula === "string" ? matricula.slice(0, 40) : null}
        rules={shortRules(rules)}
        canDelete
      />
    </div>
  );
}
