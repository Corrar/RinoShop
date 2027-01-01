import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, IdCard } from "lucide-react";
import type { CaseInfo } from "@/lib/courier/own-case";
import { type Place, PLACES } from "@/lib/courier/places";
import type { CourierProfilePage } from "@/lib/courier/queries-courier";
import { ANSWER_BY, dayText, SEAL_TEXT } from "@/lib/courier/rules";
import { localDayKey } from "@/lib/dates";
import type { StoreZone } from "@/lib/store-zone";
import { GlassCard } from "./glass-card";
import { Learn } from "./learn";
import { Missing } from "./missing";
import { AwayButton } from "./away";
import { AbsenceAnswer, AskPerson, Available, Contest, Defense, PixForm } from "./profile-panel";
import { momentText } from "./text";
import { card, GroupLabel, inkButton, Note, upper } from "./ui";

/* O perfil do motoboy em partes: a aba Perfil de /motoboys/meu e o app (/motoboy/perfil) montam a tela com as mesmas */

/** Por que ainda não dá para aceitar trabalho, e o que fazer. `answers`: o texto dele é escrito aqui mesmo; senão, um botão leva ao Perfil */
export function Situation({ on, view, answers, caseInfo: c, at = "site" }: { on: boolean; view: CourierProfilePage; answers: boolean; caseInfo: CaseInfo | null; at?: Place }) {
  const s = view.situation;
  const fix = on && (s.key === "DRAFT" || s.key === "FIX" || s.key === "CNH_EXPIRED");
  return (
    <section className={`${card} grid grid-cols-[minmax(0,1fr)] gap-3`}>
      <div>
        <h2 className="text-[17px] font-bold leading-tight tracking-[-0.02em] text-ink">{s.title}</h2>
        <p className="mt-1 text-[13.5px] leading-snug text-fg [overflow-wrap:anywhere]">{s.text}</p>
        {c?.due && (
          <p className="mt-1.5 text-[13.5px] font-semibold text-ink">
            {c.said ? `Você já contou o seu lado. Dá para acrescentar até ${c.due}.` : `Você tem até ${c.due}.`}
          </p>
        )}
        {s.key === "PENDING" && <p className="mt-1.5 text-[13px] leading-snug text-fg-2">Enquanto isso, você já vê as vagas.</p>}
        {s.key === "PAUSED" && <p className="mt-1.5 text-[13px] leading-snug text-fg-2">Durante a pausa não dá para fechar trabalho novo. O que já está marcado você pode desmarcar sem registro.</p>}
      </div>
      {fix && (
        <Link href={PLACES[at].signup} className={inkButton}>
          {s.key === "DRAFT" ? "Continuar meu cadastro" : s.answered ? "Enviar meu cadastro" : s.key === "FIX" ? "Corrigir agora" : "Mandar a CNH nova"}
        </Link>
      )}
      {on && s.key === "FIX" && !s.answered && view.canAskPerson && <AskPerson />}
      {c?.id && (answers ? <Defense caseId={c.id} said={c.said} /> : <Link href="/motoboys/meu?aba=perfil" className={inkButton}>Contar o meu lado</Link>)}
      {(s.key === "REJECTED" || s.key === "REMOVED") && (c?.appeal ? <Note tone="plain">{c.appeal}</Note> : <Contest />)}
    </section>
  );
}

/** Relato aberto com ele ainda na rede: já dá para contar o seu lado */
export function OpenCase({ caseInfo: c }: { caseInfo: CaseInfo }) {
  if (!c.id) return null;
  return (
    <section className={`${card} grid grid-cols-[minmax(0,1fr)] gap-3`}>
      <div>
        <h2 className="text-[17px] font-bold leading-tight tracking-[-0.02em] text-ink">Relato sobre você</h2>
        <p className="mt-1 text-[13.5px] leading-snug text-fg">{c.said ? "Você já contou o seu lado. Dá para acrescentar" : "Uma pessoa do Vitraa vai olhar. Dá para responder"}{c.due && ` até ${c.due}`}.</p>
      </div>
      <Defense caseId={c.id} said={c.said} />
    </section>
  );
}

const dayIn = (iso: string, tz: StoreZone) => dayText(localDayKey(new Date(iso), tz));
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Mudança recusada sem um pedido que dê para resolver ali (verification.tsx), ou ainda na fila. `on`: com a rede desligada, documento e dado novo não são recebidos */
export function ChangeNotes({ view: v, on, at = "site" }: { view: CourierProfilePage; on: boolean; at?: Place }) {
  return (
    <>
      {v.changeAnswer && !v.asks.length && (
        <section className={`${card} grid gap-3`}>
          <Note>{v.changeAnswer}</Note>
          {on && (
            <Link href={PLACES[at].signup} className={inkButton}>
              Mandar de novo
            </Link>
          )}
          {on && v.canAskPerson && <AskPerson />}
        </section>
      )}
      {v.checking && !v.check && <Note tone="plain">{v.situation.soon ? "Estamos conferindo o que você mandou. Costuma levar poucos minutos." : `Uma pessoa do Vitraa vai conferir o que você mandou, ${ANSWER_BY}.`} Você continua na rede enquanto isso.</Note>}
    </>
  );
}

const LiquidFrame = ({ children }: { children: ReactNode }) => (
  <GlassCard liquid tone="brand" label="Seu perfil">
    {children}
  </GlassCard>
);
const PlainFrame = ({ children }: { children: ReactNode }) => <section className={`${card} grid grid-cols-[minmax(0,1fr)] gap-3`}>{children}</section>;

/** Foto, nome, o que já fez, "Disponível" e o que falta. `tag`: a situação, embaixo do nome */
export function ProfileCard({ view: v, tz, tag }: { view: CourierProfilePage; tz: StoreZone; tag?: ReactNode }) {
  const r = v.record;
  const done = [r.days ? `${plural(r.days, "dia", "dias")} em ${plural(r.stores, "loja", "lojas")}` : "Nenhum dia trabalhado ainda", r.reviewed ? `em ${r.again} de ${r.reviewed} combinados, a loja chamaria de novo` : ""].filter(Boolean).join("; ");
  // no app, o cartão principal da tela é o de vidro líquido; no site, o branco de sempre
  const Frame = tag ? LiquidFrame : PlainFrame;
  return (
    <Frame>
      <div className="flex items-center gap-3">
        <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-full bg-sunken text-[22px] font-bold text-fg-2">
          {v.photo ? (
            // foto fechada: a rota confere quem está logado, e o otimizador de imagens não tem a sessão
            // eslint-disable-next-line @next/next/no-img-element
            <img data-glass-skip="" src={v.photo} alt="" width={64} height={64} className="size-full object-cover" />
          ) : (
            <span aria-hidden>{v.name.trim()[0]?.toUpperCase() ?? "?"}</span>
          )}
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-[17px] font-bold tracking-[-0.02em] text-ink">{v.name}</h2>
          <p className="text-[13px] leading-snug text-fg-2">{upper(done)}.</p>
          {tag}
        </div>
      </div>
      {v.situation.key === "APPROVED" && (
        <div className="border-t border-line pt-1">
          <Available key={`${v.available} ${v.awayUntil}`} on={v.available} away={v.awayUntil} />
          {v.available && <AwayButton tz={tz} />}
        </div>
      )}
      {v.missingText && (
        <p className="rounded-[16px] bg-sunken/70 px-3 py-2.5 text-[13px] leading-snug text-fg">
          <Missing text={v.missingText} /> A loja vê isso antes de te chamar. Você pode trabalhar assim mesmo.
        </p>
      )}
    </Frame>
  );
}

/** Quem já está na rede pode trocar CNH, foto, moto e cidades */
export const canUpdate = (v: CourierProfilePage) => ["APPROVED", "CNH_EXPIRED"].includes(v.situation.key);

/** O que aparece para a loja, conferido ou declarado */
export function SeenByStore({ view: v, tz }: { view: CourierProfilePage; tz: StoreZone }) {
  const groups = (["CHECKED", "DECLARED"] as const).map((state) => ({ state, items: v.items.filter((i) => i.state === state) })).filter((g) => g.items.length);
  return (
    <div className="px-3.5 py-3 sm:px-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[14px] font-semibold text-ink sm:text-[15px]">O que a loja vê</h2>
        <Learn title="Conferido ou declarado" className="hit relative text-[13px] font-semibold text-fg-2 underline decoration-line-2 underline-offset-[5px] hover:text-ink">
          <p>
            <b className="font-semibold text-ink">Conferido:</b> foi comparado com o seu documento naquela data. {SEAL_TEXT}
          </p>
          <p>
            <b className="font-semibold text-ink">Declarado:</b> você contou, e a loja lê assim.
          </p>
          <p>Isso não é promessa de como a pessoa vai trabalhar.</p>
        </Learn>
      </div>
      <dl className="mt-1.5 grid gap-1 text-[13px] leading-snug">
        {groups.map((g) => (
          <div key={g.state} className="flex gap-2">
            <dt className="w-[6em] shrink-0 text-fg-2">{g.state === "CHECKED" ? "Conferido" : "Declarado"}</dt>
            <dd className="min-w-0 text-ink">{upper(g.items.map((i) => i.label).join(", "))}</dd>
          </div>
        ))}
      </dl>
      {v.checkedAt && <p className="mt-1.5 text-[12.5px] text-fg-2">Documentos conferidos em {dayIn(v.checkedAt, tz)}.</p>}
    </div>
  );
}

/** "Não apareceu", marcado por uma loja */
export function Absences({ view: v, tz }: { view: CourierProfilePage; tz: StoreZone }) {
  if (!v.absences.length) return null;
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <GroupLabel>Meus registros</GroupLabel>
      <ul className={`${card} divide-y divide-line py-1!`}>
        {v.absences.map((a) => (
          <li key={a.dayId} className="py-3 text-[13px] leading-snug">
            <p className="text-fg">
              <b className="font-semibold text-ink">{a.storeName}</b> marcou que você não apareceu. {upper(a.when)}.
            </p>
            {a.canAnswer ? (
              <>
                <p className="mt-0.5 text-fg-2">Responda até {momentText(a.answerUntil, new Date().toISOString(), tz)}.</p>
                <AbsenceAnswer dayId={a.dayId} />
              </>
            ) : (
              <p className="mt-0.5 text-fg-2">{a.reply === "CAME" ? "Você respondeu: fui sim. As lojas não veem este registro." : a.reply === "PROBLEM" ? "Você respondeu: tive um problema. As lojas não veem este registro." : "Sem resposta sua. Conta por 12 meses."}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A aba Perfil. `on`: com a rede desligada, os atalhos para mandar documento e dado novo somem */
export function Profile({ view: v, tz, on }: { view: CourierProfilePage; tz: StoreZone; on: boolean }) {
  return (
    <>
      <ChangeNotes view={v} on={on} />
      <ProfileCard view={v} tz={tz} />
      <PixForm set={v.pixSet} changed={v.pixChangedAt && dayIn(v.pixChangedAt, tz)} />

      <section className="overflow-hidden rounded-[20px] vd sm:rounded-[26px]">
        {on && canUpdate(v) && (
          <Link href={PLACES.site.signup} className="flex min-h-[56px] items-center gap-3 border-b border-line px-3.5 py-2.5 transition-colors hover:bg-sunken/60 sm:px-5">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-ink" aria-hidden>
              <IdCard className="size-[17px]" />
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <b className="block text-[14px] font-semibold text-ink sm:text-[15px]">CNH, foto, moto e cidades</b>
              <span className="mt-0.5 block text-[12.5px] text-fg-2">
                {v.cnhExpires ? `CNH até ${dayText(v.cnhExpires)}` : "Atualize quando mudar"}
                {v.hasBike ? `. ${v.bikeModel}, ${v.plate}` : ". Moto da loja"}
              </span>
            </span>
            <ChevronRight className="size-[18px] shrink-0 text-fg-3" aria-hidden />
          </Link>
        )}
        <SeenByStore view={v} tz={tz} />
      </section>

      <Absences view={v} tz={tz} />
    </>
  );
}
