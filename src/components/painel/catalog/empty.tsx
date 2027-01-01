import type { ReactNode } from "react";
import Link from "next/link";
import { ClipboardList, Images, ListChecks, Plus, ScanText, type LucideIcon } from "lucide-react";
import type { StoreKind } from "@/lib/verticals";
import { cn } from "@/lib/utils";
import { dark } from "../pills";
import { GuideLink } from "../guide-invite";
import { SURFACE } from "../surface";
import { WORKS_GOAL } from "../suggested-works";

type Way = { icon: LucideIcon; title: string; text: string; href: string; label: string };
const NEW = "/painel/produtos/novo";
const LIST = "/painel/produtos/comecar";

/** O caminho mais fácil daquela loja: fotos do trabalho, cardápio fotografado, lista pronta ou, sem nada disso, o cadastro */
export function firstWay(o: { kind: StoreKind; /** quantos trabalhos já mostrou; null = não vende pelo trabalho pronto */ works: number | null; /** lê cardápio por foto */ reads: boolean; /** nomes da lista pronta do ramo */ ready: readonly string[] }): Way {
  const service = o.kind === "service";
  const names = o.ready.slice(0, 3).join(", ");
  const list: Way | null = o.ready.length ? { icon: ListChecks, title: service ? "O que você faz?" : "O que você vende?", text: `${names}${o.ready.length > 3 ? "…" : "."} Marque os seus e confira o preço.`, href: LIST, label: "Ver a lista pronta" } : null;
  if (o.works !== null && o.works < WORKS_GOAL)
    return { icon: Images, title: "Seu trabalho vende por foto", text: o.works ? `${o.works} de ${WORKS_GOAL} na sua página.` : `Mostre ${WORKS_GOAL} trabalhos que você já fez. É o que mais convence.`, href: "/painel/trabalhos/novo", label: o.works ? "Adicionar outro trabalho" : "Adicionar o primeiro trabalho" };
  if (o.kind === "food" && o.reads) return { icon: ScanText, title: "Monte seu cardápio por foto", text: "Fotografe o cardápio. O app lê os itens e os preços, e você confere.", href: "/painel/produtos/foto", label: "Ler meu cardápio" };
  return list ?? { icon: Plus, title: service ? "Coloque seus serviços" : o.kind === "food" ? "Monte seu cardápio" : "Coloque seus produtos", text: "Comece pelos que mais saem, com preço e foto.", href: NEW, label: service ? "Cadastrar o primeiro serviço" : "Cadastrar o primeiro" };
}

/** Loja sem itens: um caminho, outro menor embaixo, e o Assistente. O resto está no "⋯" */
export function EmptyCatalog({ way, list }: { way: Way; /** a lista pronta existe: vira o segundo caminho quando não é o primeiro */ list: { label: string } | null }) {
  const other = list && way.href !== LIST ? { href: LIST, label: list.label } : way.href !== NEW ? { href: NEW, label: "Cadastrar um por um" } : null;
  return (
    <Blank icon={way.icon} title={way.title} text={way.text}>
      <Link href={way.href} className={cn(dark, "w-full max-w-xs")}>
        {way.label}
      </Link>
      {other && <Link href={other.href} className={second}>{other.label}</Link>}
      <GuideLink className="mt-1 text-fg-2">Falar com o Assistente</GuideLink>
    </Blank>
  );
}

/** Loja em "produtos sob consulta" e sem itens: cadastrar é opcional */
export const OnRequestEmpty = () => (
  <Blank icon={ClipboardList} title="Seus produtos estão sob consulta" text="O cliente pergunta no WhatsApp ou manda a lista. Se quiser, mostre algumas ofertas.">
    <Link href={NEW} className={cn(dark, "w-full max-w-xs")}>
      Mostrar uma oferta
    </Link>
    <Link href="/painel/loja?secao=tipo" className={second}>
      Mudar em Minha loja
    </Link>
  </Blank>
);

const second = "inline-flex min-h-11 items-center px-4 text-[14.5px] font-semibold text-ink underline decoration-line-2 underline-offset-4";
const Blank = ({ icon: Icon, title, text, children }: { icon: LucideIcon; title: string; text: string; children: ReactNode }) => (
  <section className={cn(SURFACE, "grid justify-items-center gap-1.5 px-6 py-10 text-center")}>
    <span className="grid size-14 place-items-center rounded-full bg-sunken text-ink">
      <Icon className="size-6" aria-hidden />
    </span>
    <h2 className="mt-3 text-balance text-[22px] font-semibold leading-tight tracking-[-0.02em] text-ink">{title}</h2>
    <p className="max-w-sm text-balance text-[14.5px] leading-snug text-fg-2">{text}</p>
    <div className="mt-4 grid w-full justify-items-center gap-1">{children}</div>
  </section>
);
