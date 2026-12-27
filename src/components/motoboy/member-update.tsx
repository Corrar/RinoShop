"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ShieldCheck } from "lucide-react";
import { savePartAction } from "@/app/(site)/motoboys/actions";
import type { SignupView } from "@/lib/courier/profile";
import { type Place, PLACES } from "@/lib/courier/places";
import { ANSWER_BY, CHECKING_NOW } from "@/lib/courier/rules";
import { focusFirstError } from "@/lib/form-focus";
import { runAction } from "@/lib/safe-action";
import { cn, whatsappLink } from "@/lib/utils";
import { aboutForm, aboutOf, MemberFields, type About } from "./about-fields";
import { Consent } from "./consent";
import { FileField, type FileKind } from "./file-field";
import { AskPerson } from "./profile-panel";
import { card, GroupLabel, inkButton, Note, PageHead, pageIn } from "./ui";

/** Quem já está na rede troca a CNH, a foto e os dados da moto. Documento novo volta para a conferência, sem sair do ar */
export function MemberUpdate({ profile: p, name, cities, supportPhone, docsText, at }: { at: Place; profile: NonNullable<SignupView["profile"]>; name: string; cities: { slug: string; name: string }[]; supportPhone: string; docsText: string }) {
  const router = useRouter();
  const [about, setAbout] = useState<About>(() => aboutOf(p, name));
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [busy, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const has = (kind: string) => p.files.some((f) => f.kind === kind);
  const file = (kind: FileKind, title: string, more: Partial<Parameters<typeof FileField>[0]> = {}) => (
    <FileField kind={kind} title={title} sent={has(kind === "PHOTO" ? "PHOTO_NEW" : kind)} sentText="Recebido. Falta conferir" onSent={() => router.refresh()} {...more} />
  );
  const help = whatsappLink(supportPhone, "Olá! Preciso corrigir um dado do meu cadastro de motoboy.");
  const [allowed, setAllowed] = useState(false);
  return (
    <div className={pageIn(at)}>
      <PageHead back={{ href: PLACES[at].profile, label: "Meu perfil" }} title="Atualizar cadastro" />
      {p.key === "CNH_EXPIRED" ? <Note>{p.text}</Note> : p.changeAnswer ? <Note>{p.changeAnswer}</Note> : p.checking ? (
        <Note tone="plain">{p.soon ? CHECKING_NOW : `Uma pessoa do Vitraa vai conferir o que você mandou, ${ANSWER_BY}.`} Você continua na rede enquanto isso.</Note>
      ) : null}

      {p.canAskPerson && <AskPerson />}

      <GroupLabel>Documentos e foto</GroupLabel>
      <section className={`${card} grid grid-cols-[minmax(0,1fr)] gap-3`}>
        <Consent byPerson={p.byPerson} checked={allowed} onChange={setAllowed} />
        <div inert={!allowed} className={cn("grid grid-cols-[minmax(0,1fr)] gap-3 transition-opacity", !allowed && "opacity-45")}>
          {file("CNH", "CNH", { pdf: true, hint: "Melhor o PDF do app da CNH. Não mande print." })}
          {file("CNH_BACK", "Verso da CNH", { camera: "environment", hint: "Só se você mandou foto e a observação EAR está no verso." })}
          {file("PHOTO", "Foto do perfil", { camera: "user", hint: "Só o rosto. A loja vê a nova depois de conferida." })}
          {file("COURSE", "Certificado do curso", { pdf: true, hint: "Foto ou PDF." })}
          {p.hasBike && file("BIKE_DOC", "Documento da moto", { pdf: true, hint: "Foto ou PDF." })}
        </div>
        <p className="flex items-start gap-2 text-[12.5px] leading-snug text-fg-2">
          <ShieldCheck className="mt-px size-4 shrink-0" aria-hidden />
          Pode mandar um por vez: a conferência começa um minuto e meio depois do último. Os documentos só servem para conferir o cadastro. {docsText} A loja nunca recebe esses arquivos.
        </p>
      </section>

      <GroupLabel>Seus dados</GroupLabel>
      <form
        ref={form}
        noValidate
        className={`${card} grid grid-cols-[minmax(0,1fr)] gap-5`}
        onSubmit={(ev) => {
          ev.preventDefault();
          start(async () => {
            const r = await runAction(async () => {
              const x = (await savePartAction(2, null, aboutForm(about))) ?? { ok: false };
              return x.ok ? { ...x, message: x.message ?? "Dados guardados." } : x;
            });
            setErrors(r?.errors ?? {});
            if (r && !r.ok) window.setTimeout(() => form.current && focusFirstError(form.current, r.errors), 60);
          });
        }}
      >
        <MemberFields
          value={about}
          set={(part) => (setAbout((a) => ({ ...a, ...part })), setErrors({}))}
          errors={errors}
          cities={cities.filter((c) => c.slug !== p.citySlug)}
          before={
            <div className="rounded-[16px] bg-sunken/70 p-3">
              <dl className="grid gap-2 text-[13.5px]">
                {[
                  ["A loja vê", p.publicName],
                  ["Nome", p.legalName],
                  ["CPF", p.cpf],
                  ["Nascimento", p.birth.split("-").reverse().join("/")],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-baseline justify-between gap-3">
                    <dt className="text-fg-2">{k}</dt>
                    <dd className="min-w-0 text-right font-semibold text-ink [overflow-wrap:anywhere]">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2.5 border-t border-line pt-2 text-[12.5px] leading-snug text-fg-2">
                Só o Vitraa muda isto.{" "}
                {help && (
                  <a href={help} target="_blank" rel="noopener noreferrer" className="font-semibold text-ink underline underline-offset-2">
                    Fale com a gente
                  </a>
                )}
              </p>
            </div>
          }
        />
        <button type="submit" disabled={busy} className={cn(inkButton, "min-h-12! w-full text-[15px]!")}>
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden />} Guardar
        </button>
      </form>
    </div>
  );
}
