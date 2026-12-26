import type { Metadata } from "next";
import Link from "next/link";
import { Filter } from "lucide-react";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, PageHeader, Table } from "@/components/ui/misc";
import { Meter, sp } from "@/components/admin/bits";
import { ChipLinks } from "@/components/painel/ui";
import { requireAdmin } from "@/lib/auth";
import { getFunnel } from "@/lib/queries/funnel";
import { passText, stepLabel, type FunnelKey } from "@/lib/funnel";
import { date, number } from "@/lib/format";

export const metadata: Metadata = { title: "Funil do primeiro pedido" };

const RANGES = [7, 30, 90] as const;

/** O que costuma explicar cada queda (e onde agir) */
const DROP_HINT: Record<FunnelKey, string> = {
  views: "",
  carts: "As pessoas olham e não escolhem nada. Fotos, preços e o cardápio completo ajudam: veja quem está incompleto em Lojas › Ativação.",
  tries: "Põem na sacola e não fecham. Taxa de entrega, loja fechada ou falta de confiança costumam pesar.",
  orders: "Apertam Enviar e o pedido não sai. Veja abaixo o que travou o envio.",
};

export default async function FunnelPage({ searchParams }: PageProps<"/admin/funil">) {
  // o layout não roda em navegação de cliente (RSC só do segmento): cada página checa o papel
  await requireAdmin();
  const params = await searchParams;
  const days = RANGES.find((r) => String(r) === sp(params.dias)) ?? 30;
  const f = await getFunnel(days);
  const top = Math.max(1, ...f.steps.map((s) => s.count));
  const blockTop = Math.max(1, ...f.blocks.map((b) => b.count));

  return (
    <div className="grid grid-cols-1 gap-7">
      <PageHeader
        eyebrow="Insights"
        emoji="🧭"
        title="Funil do primeiro pedido"
        description="Quantas pessoas visitam as lojas, põem algo na sacola, tentam enviar e quantos pedidos chegam. Mostra onde o cliente desiste."
        actions={<ChipLinks items={RANGES.map((r) => ({ label: `${r} dias`, href: `/admin/funil?dias=${r}`, active: r === days }))} />}
      />

      {f.clamped && (
        <p className="-mt-3 rounded-[14px] bg-sunken px-4 py-3 text-[13px] text-fg-2">
          {!f.measured
            ? "A sacola ainda não foi medida: o funil começa a contar a partir da primeira vez que alguém puser um item na sacola."
            : `Contando desde ${date(f.since, { day: "2-digit", month: "2-digit", year: "numeric" })}, quando a sacola e o envio começaram a ser medidos: assim as etapas comparam o mesmo período.`}
        </p>
      )}

      <Card>
        <CardHeader>
          <div>
            <div className="mb-1 text-[12.5px] font-medium text-fg-2">
              {f.clamped ? `Desde ${date(f.since, { day: "2-digit", month: "2-digit" })}` : `Últimos ${days} dias`}
            </div>
            <CardTitle className="text-xl text-ink">Do olhar ao pedido</CardTitle>
          </div>
        </CardHeader>
        <CardBody className="grid gap-5">
          <ol className="grid gap-4">
            {f.steps.map((s, i) => (
              <li key={s.key} className="grid gap-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                  <span className="text-[14.5px] font-semibold text-ink">
                    {i + 1}. {s.label} <span className="text-[12.5px] font-normal text-fg-3">· {s.hint}</span>
                  </span>
                  <span className="text-[13px] text-fg-2">
                    <b className="text-[18px] font-bold tabular-nums text-ink">{number(s.count)}</b>
                    {s.pass != null && <> · {passText(s.pass)} da etapa anterior</>}
                  </span>
                </div>
                <Meter value={s.count / top} color={i === f.steps.length - 1 ? "var(--color-coral)" : "var(--color-ink)"} className="h-2.5" />
              </li>
            ))}
          </ol>
          {f.drop ? (
            <div className="rounded-[16px] bg-coral-soft px-4 py-3.5">
              <p className="text-[14px] font-semibold text-ink">
                Onde mais gente desiste: de “{stepLabel(f.drop.from)}” para “{stepLabel(f.drop.to)}”
              </p>
              <p className="mt-1 text-[13px] text-fg-2">
                {number(f.drop.lost)} {f.drop.lost === 1 ? "pessoa ficou" : "pessoas ficaram"} pelo caminho ({passText(f.drop.pass)} passaram).{" "}
                {DROP_HINT[f.drop.to]}
              </p>
            </div>
          ) : (
            <p className="text-[13px] text-fg-2">Ainda sem visitas suficientes no período para apontar onde as pessoas desistem.</p>
          )}
        </CardBody>
      </Card>

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg text-ink">O que travou o envio</CardTitle>
          </CardHeader>
          <CardBody>
            {f.blocks.length ? (
              <ul className="grid gap-3">
                {f.blocks.map((b) => (
                  <li key={b.reason ?? "outro"} className="grid gap-1">
                    <div className="flex justify-between gap-3 text-[13.5px]">
                      <span className="text-ink">{b.label}</span>
                      <b className="tabular-nums text-ink">{number(b.count)}</b>
                    </div>
                    <Meter value={b.count / blockTop} color="var(--color-coral)" />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-fg-2">Nenhum envio travado no período.</p>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg text-ink">Contato direto</CardTitle>
          </CardHeader>
          <CardBody>
            <b className="block text-[34px] font-bold leading-none tracking-[-0.03em] tabular-nums text-ink">{number(f.direct)}</b>
            <p className="mt-2 text-[13px] text-fg-2">
              Chamaram a loja no WhatsApp ou no telefone em vez de pedir pelo app. Muito contato e pouco pedido costuma ser hábito: vale
              mostrar ao lojista como responder com o link do pedido.
            </p>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg text-ink">Por loja</CardTitle>
        </CardHeader>
        <CardBody className="p-0! sm:p-0!">
          {f.stores.length ? (
            <Table>
              <thead>
                <tr>
                  <th>Loja</th>
                  <th className="text-right">Visitas</th>
                  <th className="text-right">Sacola</th>
                  <th className="text-right">Tentaram enviar</th>
                  <th className="text-right">Pedidos</th>
                  <th className="text-right">Contato direto</th>
                </tr>
              </thead>
              <tbody>
                {f.stores.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <Link href={`/admin/lojas/${s.id}`} className="font-semibold text-ink hover:underline">
                        {s.name}
                      </Link>
                      <span className="block text-[12px] text-fg-3">{s.city}</span>
                    </td>
                    <td className="text-right tabular-nums">{number(s.views)}</td>
                    <td className="text-right tabular-nums">{number(s.carts)}</td>
                    <td className="text-right tabular-nums">{number(s.tries)}</td>
                    <td className="text-right font-semibold tabular-nums text-ink">{number(s.orders)}</td>
                    <td className="text-right tabular-nums">{number(s.direct)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <EmptyState icon={<Filter />} title="Sem movimento no período" description="As lojas aparecem aqui quando recebem visitas." />
          )}
        </CardBody>
      </Card>
    </div>
  );
}
