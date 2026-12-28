import "server-only";
import { notFound, redirect } from "next/navigation";
import { MemberUpdate } from "@/components/motoboy/member-update";
import { Signup } from "@/components/motoboy/signup";
import { firstStep, stepAsked } from "@/components/motoboy/signup-steps";
import { requireUser } from "@/lib/auth";
import { type Place, PLACES } from "@/lib/courier/places";
import { signupView } from "@/lib/courier/profile";
import { db } from "@/lib/db";
import { DOCS_DELETE_TEXT } from "@/lib/legal";
import { getSettings } from "@/lib/settings";
import { SERVED_CITIES } from "@/lib/served-cities";

/** O cadastro mora no site (/motoboys/cadastro) e no app instalado (/motoboy/cadastro). Muda só para onde ele volta */
export async function SignupPage({ at, loja, passo }: { at: Place; loja: string | string[] | undefined; /** só na correção */ passo?: string | string[] }) {
  const slug = typeof loja === "string" && /^[a-z\d-]{1,80}$/.test(loja) ? loja : null;
  const user = await requireUser(undefined, `${PLACES[at].signup}${slug ? `?loja=${slug}` : ""}`);
  const [view, settings] = await Promise.all([signupView(user.id, new Date()), getSettings()]);
  const p = view.profile;
  if (view.mode === "OFF") {
    if (!p) notFound();
    redirect(at === "app" ? PLACES.app.profile : "/motoboys/meu");
  }
  // fechado para cadastro novo: a página inicial oferece o aviso
  if (!p && (view.closed || !view.cities.length)) redirect("/motoboys");
  const cities = SERVED_CITIES.map((c) => ({ slug: c.slug, name: c.name }));

  if (p && p.key !== "DRAFT" && p.key !== "FIX") {
    // em conferência, recusado, pausado ou fora: a situação e o que dá para fazer ficam no Perfil dele
    if (p.key !== "APPROVED" && p.key !== "CNH_EXPIRED") redirect(PLACES[at].profile);
    return <MemberUpdate at={at} profile={p} name={user.name} cities={cities} supportPhone={settings.supportPhone} docsText={DOCS_DELETE_TEXT} />;
  }
  const store = slug && !p ? await db.store.findFirst({ where: { slug, status: "ACTIVE", deletedAt: null, courierEntry: { allowedAt: { not: null } } }, select: { slug: true, name: true } }) : null;
  const asked = stepAsked(passo, p?.key);
  // depois de signupView, que pode mexer no cadastro. O rascunho do aparelho compara com isto
  const saved = p && (await db.courierProfile.findUnique({ where: { userId: user.id }, select: { updatedAt: true } }));
  return (
    <Signup
      at={at}
      account={user.id}
      base={saved?.updatedAt.toISOString() ?? ""}
      view={view}
      first={asked ?? firstStep(p)}
      asked={asked !== null}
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
