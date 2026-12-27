import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Check, FileCheck2, Handshake, UserRoundPen } from "lucide-react";
import { EarSheet } from "@/components/motoboy/ear-sheet";
import { Learn } from "@/components/motoboy/learn";
import { card, inkButton, Note, page, ScamNote, Tag } from "@/components/motoboy/ui";
import { Waitlist } from "@/components/motoboy/waitlist";
import { getCurrentUser } from "@/lib/auth";
import { currentCity } from "@/lib/city";
import { network } from "@/lib/courier/gate";
import { signupView } from "@/lib/courier/profile";
import { ANSWER_BY } from "@/lib/courier/rules";
import { db } from "@/lib/db";
import { COURIER_DUTY_TEXT, DUTY_TITLE } from "@/lib/legal";
import { SERVED_CITIES } from "@/lib/served-cities";
import bike from "../../../../public/brand/motoboy.webp";

export const metadata: Metadata = {
  title: "Trabalhe como motoboy",
  description: "Cadastro grátis para entregar para lojas da região. Você combina direto com a loja: dia, valor e moto.",
  alternates: { canonical: "/motoboys" },
};

const STEPS = [
  { icon: UserRoundPen, title: "Faça o cadastro", text: "Separe a CNH, um papel e uma caneta." },
  { icon: FileCheck2, title: "A gente confere", text: `Um sistema de inteligência artificial lê seus documentos. Costuma levar poucos minutos. Se precisar de uma pessoa, ${ANSWER_BY}.` },
  { icon: Handshake, title: "Combine com a loja", text: "Você escolhe a vaga, lê o contrato e recebe direto da loja." },
];

const NEEDS = [
  { title: "21 anos ou mais", text: "" },
  { title: "CNH categoria A", text: ", na validade e há pelo menos 2 anos" },
  { title: "EAR escrito na CNH", text: ": exerce atividade remunerada" },
  { title: "Capacete e colete", text: "" },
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
  const soon = net.mode === "SIGNUP";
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
      <section className="rise overflow-hidden rounded-[22px] bg-card shadow-float sm:rounded-[28px]">
        <Image src={bike} alt="" priority sizes="(max-width: 640px) 100vw, 620px" className="aspect-[1.62] w-full object-cover" />
        <div className="px-4 pb-4 pt-4 sm:px-7 sm:pb-7 sm:pt-6">
          {!p && !wait && (
            <Tag tone="good" className="mb-2.5">
              <span className="size-1.5 rounded-full bg-mint" aria-hidden /> Cadastro aberto{others.length === 1 && ` em ${others[0]}`}
            </Tag>
          )}
          <h1 className="text-balance text-[27px] font-bold leading-[1.05] tracking-[-0.04em] text-ink sm:text-[38px]">Entregue para as lojas da região</h1>
          <p className="mt-2 text-pretty text-[14px] leading-snug text-fg-2 sm:text-[16px]">O Vitraa só aproxima você da loja. Quem contrata e paga é a loja.</p>
          {p && editing && (
            <Note tone={p.key === "FIX" ? "wait" : "plain"} className="mt-3.5">
              {wait ? "Seu cadastro está guardado. Você termina quando abrir." : p.text}
            </Note>
          )}
          {!wait && (
            <Link href={p ? (off ? "/motoboys/meu?aba=combinados" : editing ? "/motoboys/cadastro" : "/motoboys/meu") : signup} className={`${inkButton} mt-4 min-h-13! w-full text-[16px]!`}>
              {p ? (off ? "Meus combinados" : editing ? "Continuar meu cadastro" : "Ver vagas") : "Quero me cadastrar"}
              {(!p || editing) && <ArrowRight className="size-[18px]" strokeWidth={2.4} aria-hidden />}
            </Link>
          )}
          {!wait && !p && <p className="mt-2.5 text-center text-[12.5px] text-fg-2">{store ? `Convite de ${store.name}. ` : ""}Grátis. Leva uns 10 minutos.</p>}
          {/* só recebendo cadastros: ninguém é chamado ainda, e isso é dito antes de ele começar */}
          {soon && !wait && (
            <p className="mt-3.5 border-t border-line pt-3 text-[13px] leading-snug text-fg-2">
              <b className="font-semibold text-ink">As lojas ainda não contratam por aqui.</b>{(!p || editing) && " Faça o cadastro agora e fique pronto para quando abrir."}
            </p>
          )}
        </div>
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

      {/* quem já se cadastrou não precisa mais saber o que é preciso */}
      {(!p || p.key === "DRAFT") && (
        <section className={card}>
          <h2 className="text-[17px] font-bold tracking-[-0.02em] text-ink sm:text-[19px]">Você precisa ter</h2>
          <ul className="mt-3 grid gap-2.5">
            {NEEDS.map((n) => (
              <li key={n.title} className="flex items-start gap-3">
                <span className="mt-px grid size-6 shrink-0 place-items-center rounded-full bg-mint-soft text-mint-deep" aria-hidden>
                  <Check className="size-3.5" strokeWidth={3} />
                </span>
                <p className="min-w-0 text-[14.5px] leading-snug text-fg">
                  <b className="font-semibold text-ink">{n.title}</b>
                  {n.text}
                </p>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap gap-x-5">
            <EarSheet label="O que é EAR?" />
            <Learn title="Não precisa ter" label="E o curso e a placa vermelha?">
              <p>Curso de motofrete, placa vermelha e vistoria: se não tiver, tudo bem. A loja vê antes de te chamar, e você pode trabalhar assim mesmo.</p>
              <p>Sem moto? Também dá para se cadastrar. Algumas lojas emprestam a delas.</p>
            </Learn>
          </div>
        </section>
      )}

      <section className={card}>
        <h2 className="text-[17px] font-bold tracking-[-0.02em] text-ink sm:text-[19px]">Como funciona</h2>
        <ol className="mt-3.5 grid">
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative flex items-start gap-3 pb-5 last:pb-0">
              {i < STEPS.length - 1 && <span className="absolute bottom-0 left-[19px] top-10 w-[2px] bg-line" aria-hidden />}
              <span className="relative grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-ink" aria-hidden>
                <s.icon className="size-[18px]" strokeWidth={1.9} />
              </span>
              <div className="min-w-0 pt-0.5">
                <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] font-bold leading-tight tracking-[-0.01em] text-ink">
                  {i + 1}. {s.title}
                  {soon && i === STEPS.length - 1 && <Tag tone="wait">Em breve</Tag>}
                </h3>
                <p className="mt-0.5 text-[13px] leading-snug text-fg-2">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <section className={card}>
        <h2 className="text-[17px] font-bold tracking-[-0.02em] text-ink sm:text-[19px]">{DUTY_TITLE}</h2>
        <ul className="mt-3 grid gap-2.5">
          {COURIER_DUTY_TEXT.map((t) => (
            <li key={t} className="flex items-start gap-3 text-[14px] leading-snug text-fg">
              <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-ink" aria-hidden />
              <span className="min-w-0">{t}</span>
            </li>
          ))}
        </ul>
      </section>
      <ScamNote />
    </div>
  );
}
