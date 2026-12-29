"use client";

import { useState, type ChangeEvent } from "react";
import { Banknote, Camera, Car, Check, ListChecks, Phone, Plus, Repeat, TextQuote } from "lucide-react";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ButtonLink } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/misc";
import { DraftNotice } from "@/components/ui/draft-notice";
import { useFormDraft } from "@/components/ui/use-draft";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { FormSection, MoneyInput, OptionCard, PendingButton, PillRadio, useActionForm } from "@/components/painel/fields";
import { OpenedMark } from "@/components/painel/opened-mark";
import { PhotoListInput } from "@/components/painel/photo-list-input";
import { saveVehicle } from "@/app/painel/veiculos/actions";
import {
  FUELS,
  GEARBOXES,
  KIND_LABEL,
  MOTO_FEATURES,
  VEHICLE_FEATURES,
  VEHICLE_KINDS,
  VEHICLE_MAX_FEATURES,
  VEHICLE_MAX_PHOTOS,
  VEHICLE_PAYMENTS,
  type VehicleKind,
  type VehiclePayment,
} from "@/lib/vehicles";
import { withTypedItem } from "@/lib/typed-item";
import { cn } from "@/lib/utils";

/** campos de texto já no formato de tela ("45.000", "45.900,00") */
export type VehicleFormItem = {
  id?: string;
  kind: VehicleKind;
  brand: string;
  model: string;
  version: string;
  yearMade: string;
  yearModel: string;
  km: string;
  price: string;
  fuel: string;
  gearbox: string;
  color: string;
  features: string[];
  description: string;
  images: string[];
  payments: VehiclePayment[];
  paymentNote: string;
  acceptsTrade: boolean;
  tradeNote: string;
  contactName: string;
  contactPhone: string;
};

const BRANDS = [
  "BMW", "BYD", "Chevrolet", "Citroën", "Dafra", "Fiat", "Ford", "Haojue", "Honda", "Hyundai", "Iveco", "Jeep", "Kawasaki", "Kia",
  "Mercedes-Benz", "Mitsubishi", "Nissan", "Peugeot", "RAM", "Renault", "Royal Enfield", "Scania", "Shineray", "Suzuki", "Toyota", "Volkswagen", "Volvo", "Yamaha",
];
const COLORS = ["Branco", "Preto", "Prata", "Cinza", "Vermelho", "Azul", "Bege", "Marrom", "Verde", "Amarelo"];

const digits = (v: string) => v.replace(/\D/g, "");
const thousands = (v: string) => digits(v).slice(0, 7).replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ".");

type Fields = Omit<VehicleFormItem, "id" | "images" | "payments"> & { payments: string[]; /** opcional escrito e ainda não confirmado no "+" */ otherFeature: string };
type TextField = { [K in keyof Fields]: string extends Fields[K] ? K : never }[keyof Fields];

/** Formulário de um veículo (criar ou editar) */
export function VehicleForm({ item, opened, storePhone, storeSlug }: { item: VehicleFormItem; /** veículo salvo: como ele estava quando a tela abriu (openedMark) */ opened?: string; /** WhatsApp da loja, já formatado */ storePhone: string; storeSlug: string }) {
  const { state, pending, onSubmit, err } = useActionForm(saveVehicle);
  const { id, images: savedImages, ...saved } = item;
  const origin: Fields = { ...saved, otherFeature: "" };
  const [f, setF] = useState(origin);
  const [images, setImages] = useState(savedImages);
  const [uploading, setUploading] = useState(false);
  // o voltar do celular sai sem perguntar: o que foi preenchido fica no rascunho
  const draft = useFormDraft(`veiculo:${storeSlug}:${id ?? "novo"}`, { f, images }, { f: origin, images: savedImages }, { f: setF, images: setImages }, state);
  useUnsavedGuard((draft.dirty || uploading) && !pending);

  const set = (patch: Partial<Fields>) => setF((o) => ({ ...o, ...patch }));
  const text = (name: TextField) => ({
    name,
    value: f[name],
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set({ [name]: e.target.value }),
  });
  const moto = f.kind === "MOTO";

  return (
    <form
      onSubmit={(e) => {
        draft.clear();
        onSubmit(e);
      }}
      className="grid grid-cols-[minmax(0,1fr)] gap-5"
      noValidate
    >
      {id && <input type="hidden" name="id" value={id} />}
      <OpenedMark value={opened} />
      <DraftNotice show={draft.restored} onDiscard={draft.discard} />

      <FormSection title="Fotos" icon={<Camera />} description="Frente, traseira, lados, painel, bancos, motor e pneus. Escolha várias de uma vez.">
        <PhotoListInput name="images" value={images} onChange={setImages} max={VEHICLE_MAX_PHOTOS} noun="veículo" onBusy={setUploading} />
        {err("images") && <p className="mt-2 text-xs text-danger">{err("images")?.[0]}</p>}
      </FormSection>

      <FormSection title="Veículo" icon={<Car />}>
        <div className="grid gap-4">
          <Field label="Tipo" error={err("kind")}>
            <PillRadio
              name="kind"
              value={f.kind}
              onChange={(kind) => set({ kind })}
              options={VEHICLE_KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Marca" htmlFor="v-brand" error={err("brand")}>
              <Input id="v-brand" {...text("brand")} list="v-brands" maxLength={30} placeholder="Ex.: Volkswagen" autoComplete="off" />
            </Field>
            <Field label="Modelo" htmlFor="v-model" error={err("model")}>
              <Input id="v-model" {...text("model")} maxLength={40} placeholder={moto ? "Ex.: CG 160" : "Ex.: Gol"} autoComplete="off" />
            </Field>
          </div>
          <Field label="Versão (opcional)" htmlFor="v-version" error={err("version")}>
            <Input id="v-version" {...text("version")} maxLength={60} placeholder={moto ? "Ex.: Titan" : "Ex.: 1.0 MPI Trendline"} autoComplete="off" />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Ano de fabricação" htmlFor="v-made" error={err("yearMade")}>
              <Input id="v-made" {...text("yearMade")} inputMode="numeric" maxLength={4} placeholder="2019" autoComplete="off" />
            </Field>
            <Field label="Ano do modelo" htmlFor="v-year" error={err("yearModel")}>
              <Input id="v-year" {...text("yearModel")} inputMode="numeric" maxLength={4} placeholder="2020" autoComplete="off" />
            </Field>
            <Field label="Quilometragem" htmlFor="v-km" error={err("km")}>
              <Input id="v-km" name="km" inputMode="numeric" value={f.km} onChange={(e) => set({ km: thousands(e.target.value) })} placeholder="45.000" autoComplete="off" />
            </Field>
            <Field label="Cor" htmlFor="v-color" error={err("color")}>
              <Input id="v-color" {...text("color")} list="v-colors" maxLength={24} placeholder="Prata" autoComplete="off" />
            </Field>
            <Field label="Câmbio" htmlFor="v-gear">
              <Select id="v-gear" {...text("gearbox")}>
                <option value="">Não informar</option>
                {Object.entries(GEARBOXES).map(([k, l]) => (
                  <option key={k} value={k}>{l}</option>
                ))}
              </Select>
            </Field>
            <Field label="Combustível" htmlFor="v-fuel">
              <Select id="v-fuel" {...text("fuel")}>
                <option value="">Não informar</option>
                {Object.entries(FUELS).map(([k, l]) => (
                  <option key={k} value={k}>{l}</option>
                ))}
              </Select>
            </Field>
          </div>
          <datalist id="v-brands">{BRANDS.map((b) => <option key={b} value={b} />)}</datalist>
          <datalist id="v-colors">{COLORS.map((c) => <option key={c} value={c} />)}</datalist>
        </div>
      </FormSection>

      <FormSection title="Preço e pagamento" icon={<Banknote />}>
        <div className="grid gap-4">
          <Field label="Preço" htmlFor="v-price" hint="Em branco, aparece “A combinar”." error={err("price")}>
            <MoneyInput id="v-price" {...text("price")} placeholder="45.900" thousands />
          </Field>
          <Field label="Formas de pagamento">
            <Chips
              name="payments"
              label="Formas de pagamento"
              value={f.payments}
              onChange={(payments) => set({ payments })}
              options={Object.entries(VEHICLE_PAYMENTS).map(([value, label]) => ({ value, label }))}
            />
          </Field>
          <Field label="Condições (opcional)" htmlFor="v-pay" error={err("paymentNote")}>
            <Input id="v-pay" {...text("paymentNote")} maxLength={120} placeholder="Ex.: Entrada de R$ 10 mil e o resto em até 48x" />
          </Field>
          <OptionCard name="acceptsTrade" checked={f.acceptsTrade} onChange={(acceptsTrade) => set({ acceptsTrade })} icon={<Repeat />} title="Aceito troca" text="Na sua página aparece o botão “Propor troca”: o cliente já manda os dados do veículo dele." />
          {f.acceptsTrade && (
            <Field label="O que você aceita na troca (opcional)" htmlFor="v-trade" error={err("tradeNote")}>
              <Input id="v-trade" {...text("tradeNote")} maxLength={120} placeholder="Ex.: Carro ou moto de menor valor" />
            </Field>
          )}
        </div>
      </FormSection>

      <FormSection title="Opcionais e estado" icon={<ListChecks />} description="Toque no que o veículo tem.">
        <Chips
          name="features"
          label="Opcionais"
          value={f.features}
          onChange={(features) => set({ features })}
          options={(moto ? MOTO_FEATURES : VEHICLE_FEATURES).map((v) => ({ value: v, label: v }))}
          max={VEHICLE_MAX_FEATURES}
          typed={f.otherFeature}
          onTyped={(otherFeature) => set({ otherFeature })}
        />
      </FormSection>

      <FormSection title="Descrição" icon={<TextQuote />}>
        <Field label="Conte mais (opcional)" htmlFor="v-desc" error={err("description")}>
          <Textarea id="v-desc" {...text("description")} maxLength={2000} rows={5} placeholder="Revisões, detalhes de lataria, documento, motivo da venda…" />
        </Field>
      </FormSection>

      <FormSection title="Quem negocia" icon={<Phone />} description={storePhone ? `Em branco, o cliente fala no WhatsApp da loja: ${storePhone}.` : "Sua loja está sem WhatsApp: informe um número aqui."}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome do vendedor (opcional)" htmlFor="v-cname" error={err("contactName")}>
            <Input id="v-cname" {...text("contactName")} maxLength={40} placeholder="Ex.: João" />
          </Field>
          <Field label="WhatsApp do vendedor (opcional)" htmlFor="v-cphone" error={err("contactPhone")}>
            <Input id="v-cphone" {...text("contactPhone")} type="tel" inputMode="tel" maxLength={20} placeholder="(18) 99999-9999" />
          </Field>
        </div>
      </FormSection>

      {/* ao lado do botão: no alto da página o motivo ficava fora da tela */}
      <FormMessage state={state} />
      <div className="flex items-center justify-end gap-2">
        <ButtonLink href="/painel/veiculos" variant="ghost" size="lg">
          Cancelar
        </ButtonLink>
        <PendingButton pending={pending} pendingText="Salvando…" size="lg" variant="ink" disabled={uploading}>
          {uploading ? "Enviando fotos…" : id ? "Salvar veículo" : "Publicar veículo"}
        </PendingButton>
      </div>
    </form>
  );
}

/** Opções de um toque (várias ao mesmo tempo); grava a lista em JSON num campo escondido */
function Chips({
  name,
  label,
  value,
  onChange,
  options,
  max = 99,
  typed = "",
  onTyped,
}: {
  name: string;
  label: string;
  value: string[];
  onChange: (v: string[]) => void;
  options: { value: string; label: string }[];
  max?: number;
  /** a pessoa também escreve os dela: o texto ainda não confirmado no "+" */
  typed?: string;
  onTyped?: (text: string) => void;
}) {
  const known = new Set(options.map((o) => o.value));
  const all = [...options, ...value.filter((v) => !known.has(v)).map((v) => ({ value: v, label: v }))];
  const full = value.length >= max;
  // o que foi escrito e não confirmado vai junto ao salvar
  const complete = withTypedItem(value, typed, all, max);

  function add() {
    if (!typed.trim()) return;
    if (complete !== value) onChange(complete);
    onTyped?.("");
  }

  return (
    <div className="grid gap-3">
      <input type="hidden" name={name} value={JSON.stringify(complete)} />
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">
        {all.map((o) => {
          const on = value.includes(o.value);
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              disabled={!on && full}
              onClick={() => onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])}
              className={cn(
                "inline-flex min-h-10 items-center gap-1.5 rounded-full border-[1.5px] px-3.5 text-left text-[14px] font-medium transition-colors disabled:opacity-40",
                on ? "border-ink bg-ink text-on-ink" : "border-line-2 bg-card text-fg hover:border-fg-3",
              )}
            >
              {on && <Check className="size-4 shrink-0" strokeWidth={2.4} />}
              {o.label}
            </button>
          );
        })}
      </div>
      {onTyped && !full && (
        <div className="flex gap-2">
          <Input
            value={typed}
            onChange={(e) => onTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              add();
            }}
            maxLength={40}
            enterKeyHint="done"
            aria-label="Outro item"
            placeholder="Outro item…"
          />
          <button type="button" onClick={add} aria-label="Adicionar item" className="grid size-11 shrink-0 place-items-center rounded-full bg-sunken text-ink hover:bg-raised">
            <Plus className="size-5" />
          </button>
        </div>
      )}
    </div>
  );
}
