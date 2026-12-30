"use client";

import type { ReactNode } from "react";
import type { SignupView } from "@/lib/courier/profile";
import { cn } from "@/lib/utils";
import { DocField } from "./doc-field";
import { maskCnpj, maskMobile, maskPlate } from "./doc-mask";
import { Pick, Tick } from "./sheets";
import { Part, said, SField, SInput } from "./signup-kit";

type Saved = NonNullable<SignupView["profile"]>;
type Has = "DECLARED" | "NO" | "UNKNOWN";
export type About = {
  legalName: string; publicName: string; cpf: string; phone: string; alsoCities: string[]; meiCnpj: string; hasBike: "yes" | "no" | null; bikeModel: string; bikeColor: string; bikeYear: string; plate: string; hasBag: boolean;
  course: Has | null; redPlate: Has | null; inspection: Has | null; dailyFrom: string; deliveryFrom: string;
};

const answered = (v: Saved["items"][keyof Saved["items"]]): Has | null => (v === undefined ? null : v === "CHECKED" ? "DECLARED" : v);
const reaisText = (cents: number | null) => (cents === null ? "" : (cents / 100).toFixed(2).replace(".", ",").replace(",00", ""));

/** O que já estava guardado. O CPF nunca volta: a tela só mostra que ele existe, encoberto */
export const aboutOf = (p: Saved, name: string): About => ({
  legalName: p.legalName, publicName: p.publicName || (p.legalName ? "" : name.trim().split(/\s+/)[0]), cpf: "", phone: maskMobile(p.phone), alsoCities: p.alsoCities, meiCnpj: maskCnpj(p.meiCnpj),
  hasBike: p.hasBike ? "yes" : p.legalName ? "no" : null, bikeModel: p.bikeModel, bikeColor: p.bikeColor, bikeYear: p.bikeYear ? String(p.bikeYear) : "", plate: maskPlate(p.plate), hasBag: p.hasBag,
  course: answered(p.items.course), redPlate: answered(p.items.redPlate), inspection: answered(p.items.inspection), dailyFrom: reaisText(p.dailyFrom), deliveryFrom: reaisText(p.deliveryFrom),
});

/** Para a ação do servidor. "Não respondeu" vai como "Não sei" */
export function aboutForm(a: About): FormData {
  const fd = new FormData();
  const { alsoCities, hasBag, hasBike, course, redPlate, inspection, ...text } = a;
  for (const [k, v] of Object.entries(text)) fd.set(k, v);
  for (const c of alsoCities) fd.append("alsoCities", c);
  fd.set("hasBag", hasBag ? "yes" : "no");
  if (hasBike) fd.set("hasBike", hasBike);
  for (const [k, v] of Object.entries({ course, redPlate, inspection })) fd.set(k, v ?? "UNKNOWN");
  return fd;
}

type Fields = { value: About; set: (part: Partial<About>) => void; errors: Record<string, string[]> };
const first = (errors: Fields["errors"]) => (k: string) => errors[k]?.[0];

const HAS = [
  { key: "DECLARED", label: "Tenho" },
  { key: "NO", label: "Não tenho" },
  { key: "UNKNOWN", label: "Não sei" },
] as const;

export function NameFields({ value: a, set, errors, cpfSaved }: Fields & { cpfSaved: string }) {
  const e = first(errors);
  return (
    <>
      <SField id="legalName" label="Nome completo" error={e("legalName")}>
        <SInput id="legalName" name="legalName" value={a.legalName} onChange={(x) => set({ legalName: x.target.value })} autoComplete="name" maxLength={120} {...said("legalName", e("legalName"))} />
      </SField>
      <SField id="publicName" label="Como quer ser chamado" hint="A loja vê este. Pode ser o nome social." error={e("publicName")}>
        <SInput id="publicName" name="publicName" value={a.publicName} onChange={(x) => set({ publicName: x.target.value })} autoComplete="given-name" maxLength={40} {...said("publicName", e("publicName"), 1)} />
      </SField>
      <DocField kind="cpf" id="cpf" label="CPF" value={a.cpf} onChange={(cpf) => set({ cpf })} hint={cpfSaved ? `Já guardado: ${cpfSaved}. Só preencha para trocar.` : "A loja só vê no contrato fechado."} error={e("cpf")} />
    </>
  );
}

export function ContactFields({ value: a, set, errors, cities }: Fields & { cities: { slug: string; name: string }[] }) {
  const e = first(errors);
  return (
    <>
      <DocField kind="phone" id="phone" label="Seu WhatsApp" value={a.phone} onChange={(phone) => set({ phone })} autoComplete="tel-national" hint="A loja só vê depois do contrato fechado." error={e("phone")} />
      {cities.length > 0 && (
        <fieldset className="grid min-w-0 gap-1.5">
          <legend className="mb-1.5 text-[14px] font-semibold text-ink">
            Também atendo <span className="font-normal text-fg-2">(se for até lá)</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {cities.map((c) => {
              const on = a.alsoCities.includes(c.slug);
              return (
                <label key={c.slug} className={cn("inline-flex min-h-11 cursor-pointer items-center rounded-full border-[1.5px] px-4 text-[14px] font-semibold text-ink transition-colors has-focus-visible:ring-4 has-focus-visible:ring-ink/10", on ? "border-ink bg-ink text-on-ink!" : "border-line-2 hover:border-ink")}>
                  <input type="checkbox" className="sr-only" checked={on} onChange={() => set({ alsoCities: on ? a.alsoCities.filter((x) => x !== c.slug) : [...a.alsoCities, c.slug] })} />
                  {c.name}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
    </>
  );
}

export function BikeFields({ value: a, set, errors }: Fields) {
  const e = first(errors);
  return (
    <>
      <div>
        <Pick
          name="hasBike"
          label="Você tem moto para trabalhar?"
          value={a.hasBike}
          options={[
            { key: "yes", label: "Tenho moto" },
            { key: "no", label: "Só com a da loja" },
          ]}
          onChange={(hasBike) => set({ hasBike })}
        />
        {e("hasBike") && <p role="alert" className="mt-1.5 text-[13px] font-medium text-danger">Escolha uma das duas.</p>}
      </div>
      {a.hasBike === "yes" && (
        <>
          <DocField kind="plate" id="plate" label="Placa" value={a.plate} onChange={(plate) => set({ plate })} error={e("plate")} />
          <SField id="bikeModel" label="Marca e modelo" error={e("bikeModel")}>
            <SInput id="bikeModel" name="bikeModel" value={a.bikeModel} onChange={(x) => set({ bikeModel: x.target.value })} autoComplete="off" maxLength={60} placeholder="Honda CG 160" {...said("bikeModel", e("bikeModel"))} />
          </SField>
          <div className="grid grid-cols-2 gap-3">
            <SField id="bikeColor" label="Cor" error={e("bikeColor")}>
              <SInput id="bikeColor" name="bikeColor" value={a.bikeColor} onChange={(x) => set({ bikeColor: x.target.value })} autoComplete="off" maxLength={30} placeholder="Preta" {...said("bikeColor", e("bikeColor"))} />
            </SField>
            <SField id="bikeYear" label="Ano" error={e("bikeYear")}>
              <SInput id="bikeYear" name="bikeYear" value={a.bikeYear} onChange={(x) => set({ bikeYear: x.target.value.replace(/\D/g, "").slice(0, 4) })} inputMode="numeric" autoComplete="off" placeholder="opcional" {...said("bikeYear", e("bikeYear"))} />
            </SField>
          </div>
          </>
        )}
        <Tick name="hasBag" checked={a.hasBag} onChange={(hasBag) => set({ hasBag })}>
          Tenho bag (mochila de entrega)
        </Tick>
    </>
  );
}

export const COURSE_TEXT = "Qualquer resposta serve. A loja vê antes de te chamar, e você pode trabalhar assim mesmo.";
export function CourseFields({ value: a, set }: Omit<Fields, "errors">) {
  return (
    <>
      <Pick name="course" label="Curso de motofrete" value={a.course} options={HAS} onChange={(course) => set({ course })} />
      {a.hasBike === "yes" && (
        <>
          <Pick name="redPlate" label="Placa vermelha (aluguel)" value={a.redPlate} options={HAS} onChange={(redPlate) => set({ redPlate })} />
          <Pick name="inspection" label="Vistoria do Detran em dia" value={a.inspection} options={HAS} onChange={(inspection) => set({ inspection })} />
          </>
        )}
    </>
  );
}

export function PriceFields({ value: a, set, errors }: Fields) {
  const e = first(errors);
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        {(["dailyFrom", "deliveryFrom"] as const).map((k) => (
          <SField key={k} id={k} label={k === "dailyFrom" ? "Diária a partir de" : "Entrega a partir de"} error={e(k)}>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[15px] text-fg-3" aria-hidden>
                R$
              </span>
              <SInput id={k} name={k} value={a[k]} onChange={(x) => set({ [k]: x.target.value.replace(/[^\d.,]/g, "") })} inputMode="decimal" autoComplete="off" className="pl-10" {...said(k, e(k))} />
            </div>
          </SField>
        ))}
      </div>
    </>
  );
}

export function MeiField({ value: a, set, errors }: Fields) {
  const e = first(errors);
  return (
    <DocField kind="cnpj" id="meiCnpj" label="CNPJ do seu MEI" optional value={a.meiCnpj} onChange={(meiCnpj) => set({ meiCnpj })} error={e("meiCnpj")} />
  );
}

/** Os mesmos campos de uma vez, para quem já está na rede: nome e CPF só mudam pelo Vitraa */
export function MemberFields({ cities, before, ...f }: Fields & { cities: { slug: string; name: string }[]; before: ReactNode }) {
  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {before}
        <ContactFields {...f} cities={cities} />
      </div>
      <Part flat title="Sua moto">
        <BikeFields {...f} />
      </Part>
      <Part flat title="Curso e placa" text={COURSE_TEXT}>
        <CourseFields {...f} />
      </Part>
      <Part flat title="Se quiser" text="Tudo aqui é opcional.">
        <PriceFields {...f} />
        <MeiField {...f} />
      </Part>
    </>
  );
}
