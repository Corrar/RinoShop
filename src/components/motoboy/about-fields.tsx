"use client";

import type { ReactNode } from "react";
import { maskPhone } from "@/components/painel/phone-mask";
import type { SignupView } from "@/lib/courier/profile";
import { cn } from "@/lib/utils";
import { Pick, Tick } from "./sheets";
import { maskCnpj, maskCpf, Part, said, SField, SInput } from "./signup-kit";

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
  legalName: p.legalName, publicName: p.publicName || (p.legalName ? "" : name.trim().split(/\s+/)[0]), cpf: "", phone: maskPhone(p.phone), alsoCities: p.alsoCities, meiCnpj: maskCnpj(p.meiCnpj),
  hasBike: p.hasBike ? "yes" : p.legalName ? "no" : null, bikeModel: p.bikeModel, bikeColor: p.bikeColor, bikeYear: p.bikeYear ? String(p.bikeYear) : "", plate: p.plate, hasBag: p.hasBag,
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
      <SField id="legalName" label="Nome completo" hint="Igual ao da CNH." error={e("legalName")}>
        <SInput id="legalName" name="legalName" value={a.legalName} onChange={(x) => set({ legalName: x.target.value })} autoComplete="name" maxLength={120} {...said("legalName", e("legalName"), 1)} />
      </SField>
      <SField id="publicName" label="Como quer ser chamado" hint="É o nome que a loja vê. Pode ser o nome social." error={e("publicName")}>
        <SInput id="publicName" name="publicName" value={a.publicName} onChange={(x) => set({ publicName: x.target.value })} autoComplete="given-name" maxLength={40} {...said("publicName", e("publicName"), 1)} />
      </SField>
      <SField id="cpf" label="CPF" hint={cpfSaved ? `Já guardado: ${cpfSaved}. Só preencha para trocar.` : "Fica cifrado. A loja só vê no contrato fechado."} error={e("cpf")}>
        <SInput id="cpf" name="cpf" value={a.cpf} onChange={(x) => set({ cpf: maskCpf(x.target.value) })} inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" {...said("cpf", e("cpf"), 1)} />
      </SField>
    </>
  );
}

export function ContactFields({ value: a, set, errors, cities }: Fields & { cities: { slug: string; name: string }[] }) {
  const e = first(errors);
  return (
    <>
      <SField id="phone" label="Seu WhatsApp" hint="A loja só vê depois do contrato fechado." error={e("phone")}>
        <SInput id="phone" name="phone" type="tel" value={a.phone} onChange={(x) => set({ phone: maskPhone(x.target.value) })} inputMode="tel" autoComplete="tel-national" placeholder="(18) 90000-0000" {...said("phone", e("phone"), 1)} />
      </SField>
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
          <SField id="bikeModel" label="Marca e modelo" error={e("bikeModel")}>
            <SInput id="bikeModel" name="bikeModel" value={a.bikeModel} onChange={(x) => set({ bikeModel: x.target.value })} autoComplete="off" maxLength={60} placeholder="Honda CG 160" {...said("bikeModel", e("bikeModel"))} />
          </SField>
          <div className="grid grid-cols-[1.25fr_1fr_1fr] gap-2.5">
            <SField id="plate" label="Placa" error={e("plate")}>
              <SInput id="plate" name="plate" value={a.plate} onChange={(x) => set({ plate: x.target.value.toUpperCase().slice(0, 8) })} autoComplete="off" autoCapitalize="characters" placeholder="ABC1D23" className="px-3!" {...said("plate", e("plate"))} />
            </SField>
            <SField id="bikeColor" label="Cor" error={e("bikeColor")}>
              <SInput id="bikeColor" name="bikeColor" value={a.bikeColor} onChange={(x) => set({ bikeColor: x.target.value })} autoComplete="off" maxLength={30} placeholder="Preta" className="px-3!" {...said("bikeColor", e("bikeColor"))} />
            </SField>
            <SField id="bikeYear" label="Ano" error={e("bikeYear")}>
              <SInput id="bikeYear" name="bikeYear" value={a.bikeYear} onChange={(x) => set({ bikeYear: x.target.value.replace(/\D/g, "").slice(0, 4) })} inputMode="numeric" autoComplete="off" placeholder="opcional" className="px-3! placeholder:text-[13px]" {...said("bikeYear", e("bikeYear"))} />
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
    <SField id="meiCnpj" label="CNPJ do seu MEI" optional error={e("meiCnpj")}>
      <SInput id="meiCnpj" name="meiCnpj" value={a.meiCnpj} onChange={(x) => set({ meiCnpj: maskCnpj(x.target.value) })} inputMode="numeric" autoComplete="off" placeholder="00.000.000/0000-00" {...said("meiCnpj", e("meiCnpj"))} />
    </SField>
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
