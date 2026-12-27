"use server";

import type { AddonChoiceInput, AddonGroupInput, ItemPlace } from "@/lib/addons";
import { itemsText, namesText as some } from "@/lib/addons";
import { addonsChanged } from "@/lib/addons-refresh";
import {
  AddonError, createAddonGroup, deleteAddonGroup, duplicateAddonGroup, mergeRepeats, removeAddonChoice, restoreAddonGroup, saveAddonChoice, saveAddonGroup, setAddonItems, setAddonOff, setOwnChoices, shareProductGroup, sortAddonGroups,
  type AddonView, type DeletedGroup, type LinkResult, type OwnChange,
} from "@/lib/addons-server";
import { requireMerchant } from "@/lib/auth";

/* Painel › Produtos › Adicionais. Cada ação confere o dono da loja; id de grupo ou item de outra loja nunca é achado. */

/** `code`: CHANGED = recarregar; CONFIRM = mostrar a mensagem como pergunta e mandar de novo com `sure`. `field`: ver checkAddonGroup */
export type AddonResult = { ok: true; message: string; group?: AddonView; /** o que mandar de volta no "Desfazer" */ places?: ItemPlace[]; deleted?: DeletedGroup } | { ok: false; message: string; code?: "CHANGED" | "CONFIRM"; field?: string };

type Done = Omit<Extract<AddonResult, { ok: true }>, "ok">;

async function run(work: (storeId: string) => Promise<Done & { back?: string[] }>): Promise<AddonResult> {
  const { store } = await requireMerchant();
  try {
    const { back, ...done } = await work(store.id);
    addonsChanged(store.slug, back ?? done.group?.back);
    return { ok: true, ...done };
  } catch (e) {
    if (e instanceof AddonError) return { ok: false, message: e.message, ...e.extra };
    throw e;
  }
}

/** "Salvo em 12 itens" */
const savedIn = (g: AddonView) => (g.productIds.length ? `Salvo em ${itemsText(g.productIds.length)}.` : "Salvo.");

function linked({ group, full, own, places }: LinkResult, done: string): Done {
  const left = [
    ...(full.length ? [`Não coube em ${some(full)}: cada item aceita até 8 grupos.`] : []),
    ...(own.length ? [`Não entrou em ${some(own)}: já ${own.length > 1 ? "têm" : "tem"} “${group.name}” só ${own.length > 1 ? "deles" : "dele"}.`] : []),
  ];
  return { group, places, message: [done, ...left].join(" ") };
}

/** Novo grupo; `productIds` = itens em que ele já entra valendo */
export async function createGroup(input: AddonGroupInput, productIds: string[] = []): Promise<AddonResult> {
  return run(async (id) => {
    const r = await createAddonGroup(id, input, productIds);
    const n = r.group.productIds.length;
    return linked(r, n ? `“${r.group.name}” criado e já vale em ${itemsText(n)}.` : `“${r.group.name}” criado. Escolha em quais itens ele vale.`);
  });
}

/** Salva o grupo inteiro (nome, regra e a lista na ordem da tela). `rev` = group.rev que estava na tela */
export async function saveGroup(groupId: string, rev: number, input: AddonGroupInput, sure = false): Promise<AddonResult> {
  return run(async (id) => {
    const group = await saveAddonGroup(id, groupId, rev, input, sure === true);
    return { group, message: savedIn(group) };
  });
}

/** Um adicional só: novo (sem id, ou com um id de newAddonId) ou mudança de nome, preço ou minutos do que já existe */
export async function saveChoice(groupId: string, choice: Partial<AddonChoiceInput>, sure = false): Promise<AddonResult> {
  return run(async (id) => {
    const group = await saveAddonChoice(id, groupId, choice, sure === true);
    return { group, message: savedIn(group) };
  });
}

/** Apaga um adicional de vez */
export async function removeChoice(groupId: string, choiceId: string, sure = false): Promise<AddonResult> {
  return run(async (id) => {
    const group = await removeAddonChoice(id, groupId, choiceId, sure === true);
    return { group, message: group.productIds.length ? `Apagado de ${itemsText(group.productIds.length)}.` : "Apagado." };
  });
}

/** Chave Tem/Acabou. `off` = estado desejado; com code CONFIRM, pergunte e chame de novo com `sure` */
export async function setChoiceOff(groupId: string, choiceId: string, off: boolean, sure = false): Promise<AddonResult> {
  return run(async (id) => {
    const group = await setAddonOff(id, groupId, choiceId, off === true, sure === true);
    const name = group.choices.find((c) => c.id === choiceId)?.name ?? "Adicional";
    const where = group.productIds.length ? ` em ${itemsText(group.productIds.length)}` : "";
    return { group, message: off ? `${name} acabou: ninguém mais pede${where}.` : `${name} voltou${where}.` };
  });
}

/** "Fazer o mesmo" num grupo só do item: preço ou "acabou" das escolhas dadas */
export async function changeOwn(changes: OwnChange[], sure = false): Promise<AddonResult> {
  return run(async (id) => {
    const r = await setOwnChoices(id, changes, sure === true);
    return { back: r.back, message: r.items ? `Mudado também em ${itemsText(r.items)}.` : "Esses itens mudaram. Confira de novo." };
  });
}

/** Em quais itens vale: mande só o que mudou na lista. `swap` = itens em que o grupo só deles dá lugar a este; `places` = de um "Desfazer" */
export async function setGroupItems(groupId: string, add: string[], remove: string[], extra: { sure?: boolean; swap?: string[]; places?: ItemPlace[] } = {}): Promise<AddonResult> {
  return run(async (id) => {
    const r = await setAddonItems(id, groupId, add, remove, { sure: extra?.sure === true, swap: extra?.swap, places: extra?.places });
    const n = r.group.productIds.length;
    return linked(r, n ? `“${r.group.name}” vale em ${itemsText(n)}.` : `“${r.group.name}” não está em nenhum item.`);
  });
}

export async function duplicateGroup(groupId: string): Promise<AddonResult> {
  return run(async (id) => {
    const group = await duplicateAddonGroup(id, groupId);
    return { group, message: `“${group.name}” criado. Mude o que precisar e escolha os itens.` };
  });
}

/** Ids dos grupos na ordem da tela */
export async function sortGroups(order: string[]): Promise<AddonResult> {
  return run(async (id) => {
    await sortAddonGroups(id, order);
    return { message: "Ordem salva." };
  });
}

/** `how`: "remove" tira dos itens; "keep" deixa em cada item uma cópia só dele */
export async function deleteGroup(groupId: string, how: "remove" | "keep", sure = false): Promise<AddonResult> {
  return run(async (id) => {
    const { items: n, back, undo } = await deleteAddonGroup(id, groupId, how === "keep" ? "keep" : "remove", sure === true);
    return { back, deleted: undo, message: !n ? "Grupo apagado." : how === "keep" ? `Grupo apagado. ${itemsText(n)} ${n === 1 ? "ficou" : "ficaram"} com uma cópia.` : `Grupo apagado e tirado de ${itemsText(n)}.` };
  });
}

/** "Desfazer" da exclusão, com o `deleted` que ela devolveu */
export async function restoreGroup(deleted: DeletedGroup): Promise<AddonResult> {
  return run(async (id) => {
    const r = await restoreAddonGroup(id, deleted);
    const n = r.group.productIds.length;
    return linked(r, `“${r.group.name}” voltou${n ? ` em ${itemsText(n)}` : ""}.`);
  });
}

/** "Juntar num só": `key` de addonBoard().repeats */
export async function mergeGroups(key: string): Promise<AddonResult> {
  return run(async (id) => {
    const group = await mergeRepeats(id, key);
    return { group, message: `Pronto: “${group.name}” agora é um só em ${itemsText(group.productIds.length)}.` };
  });
}

/** "Usar em outros itens": grupo só de um item (já salvo) vira grupo da loja */
export async function shareGroup(productId: string, groupId: string): Promise<AddonResult> {
  return run(async (id) => {
    const group = await shareProductGroup(id, productId, groupId);
    return { group, message: `“${group.name}” agora é da loja. Escolha em quais outros itens ele vale.` };
  });
}
