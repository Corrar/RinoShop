"use server";

import { revalidatePath } from "@/lib/public-cache";
import { requireMerchant } from "@/lib/auth";
import { linkSavedMessage } from "@/lib/instagram/links";
import { addLinkPost, getStoreInstagram, moveLinkPost, removeLinkPost } from "@/lib/instagram/posts";
import { disconnectInstagram, syncInstagramStore } from "@/lib/instagram/sync";

export type AddPostState = { ok: boolean; message?: string } | null;

function refresh(slug: string) {
  revalidatePath("/painel/instagram");
  revalidatePath(`/loja/${slug}`);
}

/** "Adicionar" do formulário: valida o link e guarda o post no fim da lista */
export async function addInstagramLink(_: AddPostState, fd: FormData): Promise<AddPostState> {
  const { store } = await requireMerchant();
  const raw = fd.get("link");
  const r = await addLinkPost(store.id, typeof raw === "string" ? raw : "");
  if (!r.ok) return { ok: false, message: r.message };
  refresh(store.slug);
  const { posts } = await getStoreInstagram(store.id);
  return { ok: true, message: linkSavedMessage({ live: store.status === "ACTIVE", fromAccount: posts.some((p) => p.source === "API") }) };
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
