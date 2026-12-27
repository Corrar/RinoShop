import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileCheck2, Handshake, UserRoundPen } from "lucide-react";
import { Mascot } from "@/components/brand/mascot";
import { Learn } from "@/components/motoboy/learn";
import { card, inkButton, Note, page, ScamNote } from "@/components/motoboy/ui";
import { Waitlist } from "@/components/motoboy/waitlist";
import { getCurrentUser } from "@/lib/auth";
import { currentCity } from "@/lib/city";
import { network } from "@/lib/courier/gate";
import { signupView } from "@/lib/courier/profile";
import { ANSWER_BY } from "@/lib/courier/rules";
import { db } from "@/lib/db";
import { SERVED_CITIES } from "@/lib/served-cities";

export const metadata: Metadata = {
  title: "Trabalhe como motoboy",
  description: "Cadastro grátis para entregar para lojas da região. Você combina direto com a loja: dia, valor e moto.",
  alternates: { canonical: "/motoboys" },
};

const STEPS = [
  { icon: UserRoundPen, title: "Faça o cadastro", text: "Leva uns 10 minutos. Tenha a CNH na mão." },
  { icon: FileCheck2, title: "A gente confere", text: `Um sistema de inteligência artificial lê seus documentos. Costuma levar poucos minutos. Se precisar de uma pessoa, ${ANSWER_BY}.` },
  { icon: Handshake, title: "Combine com a loja", text: "Você escolhe a vaga, lê o contrato e recebe direto da loja." },
];

/** Porta de entrada do motoboy: o que é, e um botão conforme a situação de quem abriu */
export default async function CourierHome({ searchParams }: { searchParams: Promise<{ loja?: string | string[] }> }) {
  const [user, net, here, { loja }] = await Promise.all([getCurrentUser(), network(), currentCity(), searchParams]);
  const view = user && (await signupView(user.id, new Date()));
  const p = view?.profile ?? null;
  // rede desligada: a página só existe para quem já tem cadastro
  if (net.mode === "OFF" && !p) notFound();
  const slug = typeof loja === "string" && /^[a-z\d-]{1,80}$/.test(loja) ? loja : null;
  const store = slug && !p ? await db.store.findFirst({ where: { slug, status: "ACTIVE", deletedAt: null, courierEntry: { allowedAt: { not: null } } }, select: { slug: true, name: true } }) : null;

  const off = net.mode === "OFF";
  const editing = p && (p.key === "DRAFT" || p.key === "FIX");
  const signup = `/motoboys/cadastro${store ? `?loja=${store.slug}` : ""}`;
  // quem já começou o cadastro vale pela cidade dele, não pela que está vendo
  const cityClosed = !net.cities.includes(p?.citySlug ?? here.slug);
  // convite de loja vale mesmo se quem abriu está vendo outra cidade: a tela 1 confere a cidade dele
  const wait = p ? p.key === "DRAFT" && !off && Boolean(view?.closed) : view?.closed || net.signupPaused || !net.cities.length || (cityClosed && !store);
  const paused = p ? !cityClosed : net.signupPaused || Boolean(view?.closed);
  const others = SERVED_CITIES.filter((c) => net.cities.includes(c.slug)).map((c) => c.name);

  return (
    <div className={page}>
      <section className="rise relative overflow-hidden rounded-[20px] bg-card px-4 pb-4 pt-5 text-center shadow-float sm:rounded-[28px] sm:px-8 sm:pb-8 sm:pt-7">
        <div aria-hidden className="dots pointer-events-none absolute inset-x-0 top-0 h-28 opacity-60 [mask-image:linear-gradient(#000,transparent)]" />
        <Mascot priority className="relative mx-auto w-[92px] drop-shadow-[0_14px_14px_rgb(120_40_10/.18)] sm:w-[132px]" />
        <h1 className="relative mt-3 text-balance text-[24px] font-bold leading-[1.08] tracking-[-0.035em] text-ink sm:text-[34px]">Entregue para as lojas da região</h1>
        <p className="relative mx-auto mt-2 max-w-[380px] text-pretty text-[13.5px] leading-snug text-fg-2 sm:text-[15px]">O Vitraa só aproxima você da loja. Quem contrata e paga é a loja. O cadastro é grátis.</p>
        {p && editing && (
          <div className="relative mx-auto mt-4 max-w-[380px] text-left">
            <Note tone={p.key === "FIX" ? "wait" : "plain"}>{wait ? "Seu cadastro está guardado. Você termina quando abrir." : p.text}</Note>
          </div>
        )}
        {!wait && (
          <Link href={p ? (off ? "/motoboys/meu?aba=combinados" : editing ? "/motoboys/cadastro" : "/motoboys/meu") : signup} className={`${inkButton} relative mt-4 h-12! w-full max-w-[380px] text-[15.5px]!`}>
            {p ? (off ? "Meus combinados" : editing ? "Continuar meu cadastro" : "Ver vagas") : "Quero me cadastrar"}
          </Link>
        )}
        {store && !wait && <p className="relative mt-2 text-[12.5px] text-fg-2">Convite de {store.name}</p>}
      </section>

      {wait && (
        <Waitlist
          title={paused ? "Os cadastros estão pausados. Quer um aviso?" : "A rede ainda não abriu na sua cidade. Quer um aviso?"}
          text={!paused && others.length ? `Por enquanto, em ${new Intl.ListFormat("pt-BR").format(others)}.` : undefined}
          cities={SERVED_CITIES.map((c) => ({ slug: c.slug, name: c.name }))}
          city={p?.citySlug ?? here.slug}
          loginHref={user ? null : `/entrar?next=${encodeURIComponent("/motoboys")}`}
        />
      )}
      {wait && others.length > 0 && !paused && !net.signupPaused && (
        <Link href={signup} className="justify-self-center py-2 text-[13.5px] font-semibold text-ink underline decoration-line-2 underline-offset-[5px]">
          Moro em {others.length === 1 ? others[0] : "uma dessas cidades"}
        </Link>
      )}

      <section className={card}>
        <ol className="grid gap-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-ink" aria-hidden>
                <s.icon className="size-[18px]" strokeWidth={1.9} />
              </span>
              <div className="min-w-0">
                <h2 className="text-[15px] font-bold leading-tight tracking-[-0.01em] text-ink">
                  {i + 1}. {s.title}
                </h2>
                <p className="mt-0.5 text-[13px] leading-snug text-fg-2">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-3 border-t border-line pt-1">
          <Learn title="O que você precisa ter" label="O que preciso ter?">
            <ul className="grid list-disc gap-2 pl-5">
              <li>21 anos ou mais.</li>
              <li>CNH categoria A há pelo menos 2 anos, válida e com EAR escrito nela (exerce atividade remunerada).</li>
              <li>Capacete e colete.</li>
            </ul>
            <p>Curso de motofrete, placa vermelha e vistoria: se não tiver, tudo bem. A loja vê antes de te chamar, e você pode trabalhar assim mesmo.</p>
            <p>Sem moto? Algumas lojas emprestam a delas.</p>
          </Learn>
        </div>
      </section>
      <ScamNote />
    </div>
  );
}
