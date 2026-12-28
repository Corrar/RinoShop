import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnrollTracker } from "@/components/site/enrollment/enroll-tracker";
import { getCurrentUser } from "@/lib/auth";
import { visibleStoreWhere } from "@/lib/billing";
import { db } from "@/lib/db";
import { enrollmentSnapshot, getTrackedEnrollment } from "@/lib/enrollments";
import { pushPublicKey } from "@/lib/push";
import { siteUrl } from "@/lib/site";
import { storeZone } from "@/lib/store-zone";

// sem escola nem nome do aluno: o link pode ser colado numa conversa e virar prévia
export const metadata: Metadata = { title: "Acompanhar matrícula", robots: { index: false, follow: false } };

export default async function EnrollmentPage({ params, searchParams }: PageProps<"/matricula/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const token = typeof sp.t === "string" ? sp.t : null;
  const user = await getCurrentUser();
  const e = await getTrackedEnrollment(id, token, user?.id ?? null);
  if (!e) notFound();
  const { store, storeGone } = e;
  const [pushKey, storeOpen] = await Promise.all([
    // confirmada com aulas: ainda vêm lembretes e horários para escolher
    (e.status === "NEW" || e.status === "WAITLIST" || (e.status === "CONFIRMED" && e.schedule)) && !storeGone ? pushPublicKey() : null,
    // escola suspensa ou com plano vencido: a página dela daria "não encontrado"
    storeGone ? false : db.store.count({ where: { AND: [await visibleStoreWhere(), { slug: store.slug }] } }).then((n) => n > 0),
  ]);

  return (
    <div className="mx-auto max-w-[720px] px-4 pb-10 pt-4 sm:px-6 md:pt-8">
      <EnrollTracker
        token={token}
        pushKey={pushKey}
        origin={siteUrl()}
        initial={enrollmentSnapshot(e)}
        enrollment={{
          id: e.id,
          productId: e.productId,
          courseName: e.courseName,
          classText: e.classText,
          studentName: e.studentName,
          guardianName: e.guardianName,
          note: e.note,
          monthly: e.monthly,
          enrollFee: e.enrollFee,
          material: e.material,
          lessonsMonth: e.lessonsMonth,
          lessonMin: e.lessonMin,
          createdAt: e.createdAt.toISOString(),
          hasAccount: e.hasAccount,
          store: {
            name: store.name,
            logoUrl: store.logoUrl,
            brandColor: store.brandColor,
            tz: storeZone(store.state),
            href: storeOpen ? `/loja/${store.slug}` : null,
            whatsapp: storeGone ? null : store.whatsapp,
            phone: storeGone ? null : store.phone,
            gone: storeGone,
          },
        }}
      />
    </div>
  );
}
