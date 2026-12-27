import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { MemberUpdate } from "@/components/motoboy/member-update";
import { Signup } from "@/components/motoboy/signup";
import { requireUser } from "@/lib/auth";
import { signupView, type SignupView } from "@/lib/courier/profile";
import { openAsks } from "@/lib/courier/rules";
import { db } from "@/lib/db";
import { DOCS_DELETE_TEXT } from "@/lib/legal";
import { getSettings } from "@/lib/settings";
import { SERVED_CITIES } from "@/lib/served-cities";

export const metadata: Metadata = { title: "Cadastro de motoboy", robots: { index: false, follow: false } };
// a conferência automática começa no envio e roda depois da resposta (lib/courier/auto-check)
export const maxDuration = 300;

/** Para quem volta: a primeira tela com algo faltando. Tudo o que decide vem do banco, nada do endereço */
function firstStep(p: SignupView["profile"]): number {
  if (!p) return 1;
  const has = (kind: string) => p.files.some((f) => f.kind === kind);
  if (!p.legalName || !p.publicName || !p.cpf || !p.phone || (p.hasBike && !p.plate)) return 2;
  if (!has("CNH") || !has("SELFIE") || !has("PHOTO")) return 3;
  // pediram o verso, que não é obrigatório para todo mundo
  if (p.key === "FIX" && /verso/.test(p.text) && !has("CNH_BACK")) return 3;
  // pediram correção e ela não é de arquivo: é algum dado digitado
  return p.key === "FIX" && openAsks(p.asks, p.files.map((f) => f.kind)).length ? 2 : 4;
}

export default async function CourierSignupPage({ searchParams }: { searchParams: Promise<{ loja?: string | string[] }> }) {
  const { loja } = await searchParams;
  const slug = typeof loja === "string" && /^[a-z\d-]{1,80}$/.test(loja) ? loja : null;
  const user = await requireUser(undefined, `/motoboys/cadastro${slug ? `?loja=${slug}` : ""}`);
  const [view, settings] = await Promise.all([signupView(user.id, new Date()), getSettings()]);
  const p = view.profile;
  if (view.mode === "OFF") {
    if (!p) notFound();
    redirect("/motoboys/meu");
  }
  // fechado para cadastro novo: a página inicial oferece o aviso
  if (!p && (view.closed || !view.cities.length)) redirect("/motoboys");
  const cities = SERVED_CITIES.map((c) => ({ slug: c.slug, name: c.name }));

  if (p && p.key !== "DRAFT" && p.key !== "FIX") {
    // em conferência, recusado, pausado ou fora: a situação e o que dá para fazer ficam no Perfil dele
    if (p.key !== "APPROVED" && p.key !== "CNH_EXPIRED") redirect("/motoboys/meu?aba=perfil");
    return <MemberUpdate profile={p} name={user.name} cities={cities} supportPhone={settings.supportPhone} docsText={DOCS_DELETE_TEXT} />;
  }
  const store = slug && !p ? await db.store.findFirst({ where: { slug, status: "ACTIVE", deletedAt: null, courierEntry: { allowedAt: { not: null } } }, select: { slug: true, name: true } }) : null;
  return (
    <Signup
      view={view}
      first={firstStep(p)}
      name={user.name}
      email={user.email}
      cities={cities}
      openCities={cities.filter((c) => view.cities.includes(c.slug))}
      store={store}
      supportPhone={settings.supportPhone}
      docsText={DOCS_DELETE_TEXT}
    />
  );
}
