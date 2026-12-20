import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { InviteMerchantForm } from "@/components/admin/invite-form";
import { pill } from "@/components/site/bits";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { emailEnabled } from "@/lib/email";
import { cn } from "@/lib/utils";
import { categoryEmoji } from "@/lib/visuals";
import { inviteMerchant } from "./actions";

export const metadata: Metadata = { title: "Cadastrar loja" };

export default async function NewStorePage() {
  await requireAdmin();
  const [categories, liveStores] = await Promise.all([
    db.category.findMany({
      where: { active: true },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, slug: true, icon: true, color: true },
    }),
    db.store.count({ where: { status: "ACTIVE", deletedAt: null, isTest: false } }),
  ]);
  return (
    <div className="mx-auto grid w-full max-w-[1120px] grid-cols-[minmax(0,1fr)] gap-6 pb-10">
      <Link href="/admin/lojas" className={cn(pill(), "h-9 w-fit pl-2.5 pr-4 text-[13.5px] font-medium text-ink")}>
        <ChevronLeft className="size-4" /> Lojas
      </Link>
      <InviteMerchantForm
        action={inviteMerchant}
        categories={categories.map((c) => ({ id: c.id, name: c.name, color: c.color, emoji: categoryEmoji(c) }))}
        emailReady={emailEnabled()}
        liveStores={liveStores}
      />
    </div>
  );
}
