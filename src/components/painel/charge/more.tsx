"use client";

import type { ComponentProps, ReactNode } from "react";
import { CalendarClock, ChevronDown, FileText, Layers, Scale, Star, Store } from "lucide-react";
import { Input } from "@/components/ui/field";
import type { ComboItem } from "@/lib/combo";
import { parseMoney } from "@/lib/format";
import { SERVES_MAX } from "@/lib/measure";
import { importSection } from "@/lib/product-import";
import type { SaleWindow } from "@/lib/sale-hours";
import { cn } from "@/lib/utils";
import { catalogWord, type StoreKind } from "@/lib/verticals";
import { OptionCard, TagInput } from "../fields";
import { ComboEditor, type ComboChoice } from "../product-combo";
import { ProductOptionsEditor } from "../product-options";
import { SaleHoursEditor } from "../product-sale-hours";
import { Block, Price, Title, Wrong } from "./ui";

type Err = (key: string) => string | undefined;

/** "Mais opções": fechado, os campos continuam no formulário e vão junto no salvar */
export function MoreOptions({ open, onToggle, summary, children, className }: { open: boolean; onToggle: () => void; summary: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-3", className)}>
      <button type="button" aria-expanded={open} aria-controls="mais-opcoes" onClick={onToggle} className="flex w-full items-center gap-3 rounded-[18px] px-1 py-1.5 text-left">
        <span className="min-w-0 flex-1 text-[14px] font-semibold text-ink">
          Mais opções
          <span className="block text-[12.5px] font-normal text-fg-2">{summary}</span>
        </span>
        <ChevronDown className={cn("size-5 shrink-0 text-fg-3 transition-transform", open && "rotate-180")} />
      </button>
      <div id="mais-opcoes" hidden={!open} className={open ? "grid grid-cols-[minmax(0,1fr)] gap-3" : undefined}>
        {children}
      </div>
    </div>
  );
}

/** Adicionais, tamanhos e outras escolhas. Fica à vista: é o que mais muda numa lanchonete */
export function Addons({ services, example, seed, err, ...editor }: { services: boolean; example: string; /** muda quando o rascunho volta: o editor abre de novo com ele */ seed: number; err: Err } & ComponentProps<typeof ProductOptionsEditor>) {
  return (
    <div id="opcoes" className="scroll-mt-24">
      <Block label="Opções e adicionais">
        <Title extra="(opcional)" hint={`${example} ${services ? "O cliente escolhe e o preço e o tempo se ajustam." : "O cliente escolhe antes de pôr na sacola."}`}>
          {services ? "Variações e adicionais" : "Opções e adicionais"}
        </Title>
        <ProductOptionsEditor key={seed} {...editor} />
        <Wrong>{err("options")}</Wrong>
      </Block>
    </div>
  );
}

export function Promotion({ value, onChange, base, many, rx, err }: { value: string; onChange: (v: string) => void; /** preço normal, em centavos */ base: number; /** preço por sabor: o nome no plural */ many: string | null; rx: boolean; err: Err }) {
  const typed = rx ? "" : value;
  const cents = typed.trim() ? parseMoney(typed) || 0 : 0;
  const good = cents > 0 && cents < base;
  return (
    <Block label="Promoção">
      <div className="flex items-center gap-2.5">
        <div className="min-w-0 flex-1">
          <Title
            htmlFor="promoPrice"
            extra="(opcional)"
            hint={
              rx
                ? "Remédio com receita não pode ter promoção (regra da Anvisa)."
                : good
                  ? `${Math.round((1 - cents / base) * 100)}% de desconto. O preço normal aparece riscado.`
                  : many
                    ? `Novo preço do mais barato. O desconto em reais vale igual para todos os ${many}.`
                    : "O preço normal aparece riscado."
            }
          >
            Preço em promoção
          </Title>
        </div>
        {/* receita: o campo não vai no formulário e o servidor grava sem promoção */}
        {!rx && <Price id="promoPrice" name="promoPrice" value={typed} onChange={onChange} wrong={Boolean(err("promoPrice"))} className="w-[130px]" />}
      </div>
      <Wrong>{err("promoPrice")}</Wrong>
    </Block>
  );
}

/** "Serve até N pessoas" no item (por kg a pergunta é "1 kg serve quantas pessoas?", junto da medida) */
export function Serves({ value, onChange, err }: { value: string; onChange: (v: string) => void; err: Err }) {
  return (
    <Block label="Serve quantas pessoas">
      <div className="flex items-center gap-2.5">
        <div className="min-w-0 flex-1">
          <Title htmlFor="serves" extra="(opcional)" hint="Ajuda o cliente a escolher. Em branco, o item não diz.">
            Serve quantas pessoas?
          </Title>
        </div>
        <Input
          id="serves"
          name="serves"
          inputMode="numeric"
          maxLength={3}
          value={value}
          onChange={(e) => {
            const n = Number(e.target.value.replace(/\D/g, ""));
            onChange(n > 0 ? String(Math.min(n, SERVES_MAX)) : "");
          }}
          aria-invalid={err("serves") ? true : undefined}
          className="w-24! shrink-0 text-center"
        />
      </div>
      <Wrong>{err("serves")}</Wrong>
    </Block>
  );
}

export function Stock({ value, server, onChange, err }: { value: string; /** o do servidor quando a tela abriu: sem mexer, os pedidos de agora não são desfeitos */ server: string; onChange: (v: string) => void; err: Err }) {
  return (
    <Block label="Estoque">
      <div className="flex items-center gap-2.5">
        <div className="min-w-0 flex-1">
          <Title htmlFor="stock" extra="(opcional)" hint="Em branco, não controla. Com número, cada pedido baixa; em 0 aparece esgotado.">
            Quantos você tem?
          </Title>
        </div>
        <Input id="stock" name="stock" type="number" inputMode="numeric" min={0} max={99999} step={1} placeholder="Livre" value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={err("stock") ? true : undefined} className="w-24! shrink-0 text-center" />
      </div>
      <input type="hidden" name="stockBefore" value={server} />
      <Wrong>{err("stock")}</Wrong>
    </Block>
  );
}

/** Por kg ou medida: o valor só fecha depois de pesar */
export const WeighFirst = ({ value, onChange, word }: { value: boolean; onChange: (v: boolean) => void; word: string }) => (
  <Block label="Valor depois de pesar">
    <OptionCard name="chargeWeigh" checked={value} onChange={onChange} icon={<Scale />} title={`Fechar o valor depois de ${word}`} text="O cliente vê um valor aproximado. Quando ficar pronto, você confirma a medida e o app avisa o total. Desligado: vale o que ele pediu." />
  </Block>
);

export function Combo({ on, onToggle, value, onChange, choices, lost, price, example, fits, sized = false }: { on: boolean; onToggle: (v: boolean) => void; value: ComboItem[]; onChange: (v: ComboItem[]) => void; choices: ComboChoice[]; lost: { id: string; name: string }[]; price: number; example: string; /** só preço fixo pode ser combo */ fits: boolean; /** roupa com quantidade por tamanho */ sized?: boolean }) {
  // o pedido do combo não pergunta o tamanho: não haveria de qual baixar
  if (sized && !on)
    return (
      <Block label="Combo">
        <Title hint="Peça com quantidade por tamanho não entra em combo.">Combo</Title>
      </Block>
    );
  return (
    <Block label="Combo">
      <Title hint="Junte produtos que você já vende por um preço só. As opções e o estoque de cada um continuam valendo.">Combo</Title>
      <input type="hidden" name="comboShown" value="1" />
      <input type="hidden" name="comboItems" value={JSON.stringify(value)} />
      <OptionCard name="comboOn" checked={on} onChange={onToggle} icon={<Layers />} title="Este produto é um combo" text={`Ex.: ${example}. O pedido chega com cada item escrito.`} />
      {on && sized && <Wrong>Peça com quantidade por tamanho não pode ser um combo. Cadastre o combo como outra peça.</Wrong>}
      {on && !fits && <Wrong>Combo precisa ter preço fixo e pronta entrega. Troque o jeito de cobrar ou desligue o combo.</Wrong>}
      {on && <ComboEditor choices={choices} lostNames={lost} value={value} onChange={onChange} price={price} />}
    </Block>
  );
}

export function SaleHours({ on, onToggle, value, onChange, example, err }: { on: boolean; onToggle: (v: boolean) => void; value: SaleWindow; onChange: (v: SaleWindow) => void; example: string; err: Err }) {
  return (
    <Block label="Dias e horário">
      <Title hint={`Para o que não vende o tempo todo, como ${example}.`}>Dias e horário</Title>
      <input type="hidden" name="saleHoursShown" value="1" />
      <input type="hidden" name="saleHours" value={JSON.stringify(value)} />
      <OptionCard name="saleHoursOn" checked={on} onChange={onToggle} icon={<CalendarClock />} title="Vender só em alguns dias ou horários" text="Desligado: vende sempre que a loja estiver aberta." />
      {on && <SaleHoursEditor value={value} onChange={onChange} />}
      <Wrong>{err("saleHours")}</Wrong>
    </Block>
  );
}

export function Placement({
  kind, section, onSection, sections, sectionExample, tags, onTags, tagExample, available, onAvailable, opened, featured, onFeatured, rx, onRx, pharmacy, course = false, err,
}: {
  kind: StoreKind;
  section: string;
  onSection: (v: string) => void;
  sections: string[];
  sectionExample: string;
  tags: string[];
  onTags: (v: string[]) => void;
  tagExample: string;
  available: boolean;
  onAvailable: (v: boolean) => void;
  /** "À venda" de quando a tela abriu: sem mexer nele, o servidor mantém o de agora */
  opened: boolean;
  featured: boolean;
  onFeatured: (v: boolean) => void;
  rx: boolean;
  onRx: (v: boolean) => void;
  pharmacy: boolean;
  /** curso não esgota: desmarcado, para de receber matrícula */
  course?: boolean;
  err: Err;
}) {
  return (
    <>
      <Block label="Seção e etiquetas">
        <Title htmlFor="section" hint={`Em qual parte do seu ${catalogWord(kind)} ele aparece. Ex.: ${sectionExample}.`}>
          Seção
        </Title>
        <Input id="section" name="section" list="sections" value={section} onChange={(e) => onSection(e.target.value)} placeholder={importSection(kind)} aria-invalid={err("section") ? true : undefined} />
        <datalist id="sections">
          {sections.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <Wrong>{err("section")}</Wrong>
        {sections.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {sections.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onSection(s)}
                aria-pressed={s === section}
                className={cn("h-9 max-w-full truncate rounded-full border-[1.5px] px-3.5 text-[13px] font-semibold", s === section ? "border-ink bg-ink text-on-ink" : "border-line-2 text-fg-2 transition-colors hover:border-ink hover:text-ink")}
              >
                {s}
              </button>
            ))}
          </div>
        )}
        <div className="grid gap-2 border-t border-line pt-3">
          <Title extra="(opcional)" hint={`Ajudam na busca. Ex.: ${tagExample}.`}>
            Etiquetas
          </Title>
          <TagInput name="tags" value={tags} onChange={onTags} max={10} />
          <Wrong>{err("tags")}</Wrong>
        </div>
      </Block>
      <Block label="Na loja">
        <input type="hidden" name="availableBefore" value={opened ? "1" : "0"} />
        <div className="grid grid-cols-2 gap-3">
          <OptionCard name="available" checked={available} onChange={onAvailable} icon={<Store />} title="À venda" text={course ? "Desmarque para parar de receber matrículas." : "Desmarque quando acabar: aparece como esgotado."} />
          <OptionCard name="featured" checked={featured} onChange={(v) => onFeatured(v && !rx)} icon={<Star />} title="Destaque" text={rx ? "Remédio com receita não pode ser destaque." : "Aparece primeiro na sua página."} />
          {pharmacy && (
            <OptionCard
              name="requiresPrescription"
              checked={rx}
              onChange={onRx}
              icon={<FileText />}
              title="Venda sob prescrição"
              text={`Fica no seu ${catalogWord(kind)} só para consulta: o cliente não pede pelo app e fala com você pelo WhatsApp. Sai de ofertas, das vitrines do Início, dos destaques e da busca de itens (regra da Anvisa).`}
            />
          )}
        </div>
      </Block>
    </>
  );
}
