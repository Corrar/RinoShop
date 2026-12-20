"use server";

import { revalidatePath } from "@/lib/public-cache";
import { requireMerchant } from "@/lib/auth";
import { addLinkPost, moveLinkPost, removeLinkPost } from "@/lib/instagram/posts";
import { disconnectInstagram, syncInstagramStore } from "@/lib/instagram/sync";

export type AddPostState = { ok: boolean; message: string; at: number } | null;

function refresh(slug: string) {
  revalidatePath("/painel/instagram");
  revalidatePath(`/loja/${slug}`);
}

/** "Adicionar" do formulário: valida o link e guarda o post no fim da lista */
export async function addInstagramLink(_: AddPostState, fd: FormData): Promise<AddPostState> {
  const { store } = await requireMerchant();
  const raw = fd.get("link");
  const r = await addLinkPost(store.id, typeof raw === "string" ? raw : "");
  if (r.ok) refresh(store.slug);
  return { ok: r.ok, message: r.ok ? "Post adicionado. Já aparece na sua página." : r.message, at: Date.now() };
}

export async function removeInstagramLink(id: string): Promise<void> {
  const { store } = await requireMerchant();
  await removeLinkPost(store.id, id);
  refresh(store.slug);
}

export async function moveInstagramLink(id: string, dir: "up" | "down"): Promise<void> {
  const { store } = await requireMerchant();
  await moveLinkPost(store.id, id, dir);
  refresh(store.slug);
}

/** Opção 2: buscar os posts da conta conectada agora (sem esperar o cron) */
export async function syncInstagramNow(): Promise<void> {
  const { store } = await requireMerchant();
  await syncInstagramStore(store.id);
  refresh(store.slug);
}

export async function disconnectInstagramAccount(): Promise<void> {
  const { store } = await requireMerchant();
  await disconnectInstagram(store.id);
  refresh(store.slug);
}
