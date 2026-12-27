"use client";

import { useState, useTransition } from "react";
import { Trash2, UsersRound, UserRound } from "lucide-react";
import { toast } from "@/components/ui/toast";
import { itemsText, type AddonGroupInput } from "@/lib/addons";
import { failureMessage } from "@/lib/safe-action";
import { groupInput, type DraftGroup, type LibraryGroup } from "./addon-draft";
import { Action, Actions, AskWindow, Window } from "./addons/window";

/** Salva o grupo da loja em todos os itens (a ação saveGroup de Produtos › Adicionais). CONFIRM: perguntar e mandar com `sure` */
export type SaveShared = (groupId: string, rev: number, input: AddonGroupInput, sure?: boolean) => Promise<{ ok: boolean; message: string; code?: string }>;

/** Grupo da loja aberto no cadastro do item: a versão e o conteúdo de quando abriu, e o que está na tela */
export type SharedDraft = { rev: number; from: string; group: DraftGroup; error: string | null };
export const sharedChanged = (s: SharedDraft | null): s is SharedDraft => s != null && JSON.stringify(s.group) !== s.from;

type Done = (ok: boolean) => void;

/**
 * Mudar um grupo da loja é outra gravação, separada do item. O estado fica no formulário para entrar no rascunho e
 * para o "Salvar" do item perguntar o que fazer com a mudança aberta, em vez de recusar.
 */
export function useSharedEdit(library: readonly LibraryGroup[], productId: string | undefined, onSave?: SaveShared) {
  const [shared, setShared] = useState<SharedDraft | null>(null);
  const [saving, start] = useTransition();
  const [ask, setAsk] = useState<{ text: string; done?: Done } | null>(null);
  const save = (done?: Done, sure = false) =>
    start(async () => {
      if (!shared || !onSave) return;
      try {
        const r = await onSave(shared.group.id, shared.rev, groupInput(shared.group), sure);
        if (r.code === "CONFIRM") return setAsk({ text: r.message, done });
        if (!r.ok) {
          setShared({ ...shared, error: r.message });
          return done?.(false);
        }
        setShared(null);
        toast(r.message, "success");
        done?.(true);
      } catch (e) {
        setShared({ ...shared, error: failureMessage(e) });
        done?.(false);
      }
    });
  const inItems = library.find((l) => l.id === shared?.group.id)?.productIds ?? [];
  return {
    shared,
    setShared,
    saving,
    save,
    changed: sharedChanged(shared),
    /** onde a mudança vale: "Salvar em 12 itens" */
    where: itemsText(new Set(inItems).size),
    /** o servidor perguntou: a mudança tira itens de venda ou deixa de graça */
    window: ask && (
      <AskWindow
        text={ask.text}
        yes="Mudar assim mesmo"
        onAnswer={(yes) => {
          setAsk(null);
          if (yes) save(ask.done, true);
          else ask.done?.(false);
        }}
      />
    ),
    others: inItems.some((id) => id !== productId),
  };
}

/** "Salvar" do item com um grupo da loja mudado e ainda aberto */
export function SharedLeaveWindow({ name, where, others, saving, onAll, onHere, onDrop, onClose }: { name: string; where: string; others: boolean; saving: boolean; onAll: () => void; onHere: () => void; onDrop: () => void; onClose: () => void }) {
  return (
    <Window title={`Você mudou “${name}”`} note={`Esse grupo é da loja${others ? " e vale em outros itens" : ""}. Salvar a mudança onde?`} onClose={onClose} busy={saving}>
      <Actions>
        <Action icon={<UsersRound />} label={others ? `Salvar em ${where}` : "Salvar no grupo da loja"} hint={others ? "Muda em todos de uma vez" : undefined} busy={saving} onClick={onAll} />
        <Action icon={<UserRound />} label="Só neste item" hint="Ele passa a ter uma lista só dele" busy={saving} onClick={onHere} />
        <Action icon={<Trash2 />} label="Descartar a mudança" hint="O grupo fica como estava" busy={saving} onClick={onDrop} />
      </Actions>
    </Window>
  );
}
