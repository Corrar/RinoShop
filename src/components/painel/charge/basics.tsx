"use client";

import { PackageCheck, Zap } from "lucide-react";
import { ItemArt } from "@/components/site/item-art";
import { PieceArt } from "@/components/site/piece-art";
import { Input, Textarea } from "@/components/ui/field";
import { ImageInput } from "@/components/ui/image-input";
import { LEAD_DAY_OPTIONS, LEAD_DAYS_MAX, daysText } from "@/lib/made-to-order";
import { PRODUCT_DESCRIPTION_MAX } from "@/lib/multiline";
import { RETURN_DAYS } from "@/lib/service-product";
import { durationText } from "@/lib/service-questions";
import { Block, Pills, Title, TwoWay, Wrong } from "./ui";

type Err = (key: string) => string | undefined;

/** Foto pequena com o selo de câmera e o nome ao lado */
export function PhotoName({ image, seed, emoji, name, onName, example, err, children, menu = false }: { /** peça de roupa: "Remover" fica dentro da câmera e a foto vazia é um desenho de linha */ menu?: boolean; /** foto com que o campo abre */ image: string; seed: string; emoji: string; name: string; onName: (v: string) => void; example: string; err: Err; children?: React.ReactNode }) {
  const Art = menu ? PieceArt : ItemArt;
  return (
    <Block label="Foto e nome">
      <div className="flex items-start gap-3">
        <ImageInput key={seed} name="imageUrl" defaultValue={image || null} aspect="product" crop menu={menu} label="Colocar foto" art={<Art name={name || "Item"} emoji={emoji} rounded="rounded-[18px]" className="size-full" />} className="shrink-0 pb-1.5 pr-1.5" />
        <div className="grid min-w-0 flex-1 gap-1.5">
          <Title htmlFor="name">Nome</Title>
          <Input id="name" name="name" value={name} onChange={(e) => onName(e.target.value)} placeholder={`Ex.: ${example}`} maxLength={80} aria-invalid={err("name") ? true : undefined} aria-describedby={err("name") ? "name-erro" : undefined} />
          <Wrong id="name-erro">{err("name")}</Wrong>
        </div>
      </div>
      <Wrong>{err("imageUrl")}</Wrong>
      {children}
    </Block>
  );
}

export function Description({ value, onChange, example, rows, err }: { value: string; onChange: (v: string) => void; example: string; rows: number; err: Err }) {
  return (
    <div className="grid gap-1.5">
      <Title htmlFor="description" extra="(opcional)">
        Descrição
      </Title>
      <Textarea id="description" name="description" value={value} onChange={(e) => onChange(e.target.value)} maxLength={PRODUCT_DESCRIPTION_MAX} rows={rows} aria-invalid={err("description") ? true : undefined} />
      {err("description") ? (
        <Wrong>{err("description")}</Wrong>
      ) : (
        <p className="text-[12.5px] text-fg-3">
          {example} {value.length}/{PRODUCT_DESCRIPTION_MAX}
        </p>
      )}
    </div>
  );
}

const SHORT_DAYS = [1, 2, 3, 5, 7];

/** "Já tem pronto ou faz por encomenda?" */
export function ReadyOrOrder({ lead, onLead, note, err }: { lead: number | null; onLead: (d: number | null) => void; /** aviso de que volta à venda */ note?: string | null; err: Err }) {
  // prazo já gravado fora da lista (o cadastro antigo e a planilha aceitam outros) continua aparecendo
  const days = [...new Set([...SHORT_DAYS, ...(lead ? [lead] : [])])].sort((a, b) => a - b);
  const longer = LEAD_DAY_OPTIONS.filter((d) => !days.includes(d) && d <= LEAD_DAYS_MAX);
  return (
    <Block label="Pronto ou por encomenda">
      <Title>Já tem pronto ou faz por encomenda?</Title>
      <TwoWay
        label="Já tem pronto ou faz por encomenda?"
        tall
        value={Boolean(lead)}
        onPick={(v) => onLead(v ? (lead ?? 3) : null)}
        options={[
          { value: false, text: "Tenho pronto", icon: <Zap /> },
          { value: true, text: "Por encomenda", icon: <PackageCheck /> },
        ]}
      />
      {lead && (
        <>
          <input type="hidden" name="leadTimeDays" value={lead} />
          <p className="text-[13px] text-fg-2">Precisa de quanto tempo?</p>
          <div className="flex flex-wrap gap-1.5">
            <Pills className="contents!" label="Precisa de quanto tempo?" options={days.map((value) => ({ value, text: daysText(value) }))} value={lead} onPick={onLead} />
            <span className="hit-y relative inline-flex h-9 items-center rounded-full border-[1.5px] border-dashed border-line-2 px-3.5 text-[13px] font-semibold text-ink has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-ink/10">
              Mais dias
              <select aria-label="Mais dias" value="" onChange={(e) => e.target.value && onLead(Number(e.target.value))} className="absolute inset-0 z-[1] cursor-pointer opacity-0">
                <option value="">Mais dias</option>
                {longer.map((d) => (
                  <option key={d} value={d}>
                    {daysText(d)}
                  </option>
                ))}
              </select>
            </span>
          </div>
          <Wrong>{err("leadTimeDays")}</Wrong>
        </>
      )}
      {note && (
        <p role="status" className="text-[12.5px] font-medium leading-snug text-mint-deep">
          {note}
        </p>
      )}
    </Block>
  );
}

/** Sob orçamento o prazo sai na resposta da loja. O que já estava gravado continua, à vista e com como tirar */
export function SavedLead({ lead, onRemove }: { lead: number; onRemove: () => void }) {
  return (
    <Block label="Prazo da encomenda">
      <input type="hidden" name="leadTimeDays" value={lead} />
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <Title hint="O cliente vê “Sob encomenda” neste item. Se tirar, você combina o prazo na resposta do orçamento.">Prazo de até {daysText(lead)}</Title>
        </div>
        <button type="button" onClick={onRemove} className="hit relative shrink-0 text-[13px] font-semibold text-ink underline underline-offset-4">
          Tirar o prazo
        </button>
      </div>
    </Block>
  );
}

/** durações que o lojista escolhe (minutos); null = não informar */
const DURATIONS: readonly (number | null)[] = [null, 15, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480];

const RETURN_OPTIONS = [{ value: 0, text: "Sem aviso" }, ...RETURN_DAYS.map((d) => ({ value: d as number, text: `${d} dias` }))];

/** Serviço: quanto tempo leva e de quanto em quanto tempo o cliente volta, no lugar de estoque e encomenda */
export function Duration({ value, onChange, returns, onReturns, each }: { /** por mês: "consulta". O tempo é de cada uma, e o lembrete de voltar não se aplica: as próximas já se marcam pelo pacote */ each?: string | null; value: number | null; onChange: (v: number | null) => void; /** dias até o lembrete de voltar (null = sem aviso) */ returns: number | null; onReturns: (v: number | null) => void }) {
  const ask = each ? `Quanto tempo leva cada ${each}?` : "Quanto tempo leva?";
  const list = value && !DURATIONS.includes(value) ? [...DURATIONS, value].sort((a, b) => (a ?? 0) - (b ?? 0)) : DURATIONS;
  return (
    <Block label="Quanto tempo leva">
      <input type="hidden" name="durationMin" value={value ?? ""} />
      <Title extra="(opcional)" hint="É uma média: o cliente vê “≈ 1h” e se organiza.">
        {ask}
      </Title>
      <Pills label={ask} options={list.map((d) => ({ value: d ?? 0, text: d ? durationText(d).replace("≈ ", "") : "Não informar" }))} value={value ?? 0} onPick={(v) => onChange(v || null)} />
      {!each && <div className="grid grid-cols-[minmax(0,1fr)] gap-3 border-t border-line pt-3.5">
        <input type="hidden" name="returnDays" value={returns ?? ""} />
        <Title hint="Passados esses dias do atendimento, quem ligou os avisos recebe um lembrete para marcar de novo.">
          Quando o cliente costuma voltar?
        </Title>
        <Pills label="Quando o cliente costuma voltar?" options={RETURN_OPTIONS} value={returns ?? 0} onPick={(v) => onReturns(v || null)} />
      </div>}
    </Block>
  );
}
