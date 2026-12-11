import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { Card, CardBody } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { InviteMerchantForm } from "@/components/admin/invite-form";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { emailEnabled } from "@/lib/email";
import { inviteMerchant } from "./actions";

export const metadata: Metadata = { title: "Cadastrar loja" };

export default async function NewStorePage() {
  await requireAdmin();
  const categories = await db.category.findMany({
    where: { active: true },
    orderBy: { sortOrder: "asc" },
    select: { id: true, name: true },
  });
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <Link href="/admin/lojas" className="inline-flex items-center gap-1 text-[13.5px] font-medium text-fg-2 hover:text-ink">
        <ChevronLeft className="size-4" /> Lojas
      </Link>
      <PageHeader
        eyebrow="Cadastro assistido"
        emoji="🤝"
        title="Cadastrar loja"
        description="Crie a loja de um parceiro em 1 minuto. Ela já entra ativa e o lojista recebe um link para criar a própria senha."
      />
      <Card>
        <CardBody>
          <InviteMerchantForm action={inviteMerchant} categories={categories} emailReady={emailEnabled()} />
        </CardBody>
      </Card>
    </div>
  );
}
