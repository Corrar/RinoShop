import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CreditCard, FileBadge, Mail, MapPinned, Phone, QrCode, Store } from "lucide-react";
import { Card, CardBody, CardHeader, CardTitle, Sunken } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { ActionForm, ConfirmSubmit } from "@/components/admin/action-form";
import { getAdminSettings } from "@/lib/queries/admin";
import { date } from "@/lib/format";
import { saveSettings } from "./actions";
import { requireAdmin } from "@/lib/auth";
import { verificationEnabled } from "@/lib/store-verification/run";
import { formatDocument } from "@/lib/document";
import { networkSettings } from "@/lib/courier/queries-admin";
import { SERVED_CITIES } from "@/lib/served-cities";
import { NetworkCard } from "./network-card";

export const metadata: Metadata = { title: "Configurações" };

export default async function SettingsPage() {
  // o layout não roda em navegação de cliente (RSC só do segmento): cada página checa o papel
  await requireAdmin();
  const [s, net] = await Promise.all([getAdminSettings(), networkSettings()]);
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader eyebrow="Sistema" emoji="⚙️" title="Configurações" description="Dados da plataforma exibidos para lojistas e consumidores." />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Plataforma</CardTitle>
            <span className="text-[12px] text-fg-2">atualizado {date(s.updatedAt)}</span>
          </CardHeader>
          <CardBody>
            <ActionForm action={saveSettings} className="grid grid-cols-1 gap-4">
              <Field label={<span className="inline-flex items-center gap-1.5"><Store className="size-3.5" /> Nome da plataforma</span>}>
                <Input name="platformName" defaultValue={s.platformName} required maxLength={40} />
              </Field>
              <Field
                label={<span className="inline-flex items-center gap-1.5"><QrCode className="size-3.5" /> Chave PIX</span>}
                hint="Para onde os lojistas pagam destaques e assinaturas manuais (e-mail, CPF, CNPJ, telefone ou chave aleatória). Pode digitar com pontos e traços: o Vitraa ajusta."
              >
                <Input name="pixKey" defaultValue={s.pixKey} placeholder="financeiro@vitraa.com.br" />
              </Field>
              <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
                <Field label={<span className="inline-flex items-center gap-1.5"><Mail className="size-3.5" /> E-mail de suporte</span>}>
                  <Input name="supportEmail" type="email" defaultValue={s.supportEmail} placeholder="contato@vitraa.com.br" />
                </Field>
                <Field label={<span className="inline-flex items-center gap-1.5"><Phone className="size-3.5" /> WhatsApp de suporte</span>} hint="Com DDD, só números">
                  <Input name="supportPhone" inputMode="tel" defaultValue={s.supportPhone} placeholder="18999999999" />
                </Field>
              </div>
              <fieldset className="grid grid-cols-1 gap-4 rounded-2xl border border-line p-4">
                <legend className="inline-flex items-center gap-1.5 px-1 text-[13px] font-semibold text-ink">
                  <FileBadge className="size-3.5" /> Responsável legal
                </legend>
                <p className="-mt-1 text-[12.5px] text-fg-2">
                  Aparece nos{" "}
                  <Link href="/termos" target="_blank" className="font-medium text-coral hover:underline">
                    termos de uso
                  </Link>{" "}
                  e na{" "}
                  <Link href="/privacidade" target="_blank" className="font-medium text-coral hover:underline">
                    política de privacidade
                  </Link>
                  . A lei do comércio eletrônico (Decreto 7.962/2013) pede nome e CPF ou CNPJ de quem responde pelo site.
                </p>
                <Field label="Nome completo ou razão social">
                  <Input name="legalName" defaultValue={s.legalName} maxLength={120} placeholder="Maria da Silva ou Vitraa Tecnologia LTDA" />
                </Field>
                <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
                  <Field label="CPF ou CNPJ" hint="Pode digitar com pontos e traços">
                    <Input name="legalDocument" inputMode="numeric" defaultValue={formatDocument(s.legalDocument)} maxLength={18} />
                  </Field>
                  <Field label="Cidade/UF" hint="Opcional">
                    <Input name="legalCity" defaultValue={s.legalCity} maxLength={80} placeholder="Rinópolis/SP" />
                  </Field>
                </div>
              </fieldset>
              <Field
                label={<span className="inline-flex items-center gap-1.5"><MapPinned className="size-3.5" /> Bairros da cidade</span>}
                hint="Um por linha. É a lista que o cliente escolhe no endereço de entrega e onde cada loja define a taxa por bairro. Vazio: usamos os bairros das lojas cadastradas."
              >
                <Textarea name="neighborhoods" defaultValue={s.neighborhoods} rows={7} placeholder={"Centro\nVila Nova\nJardim Alvorada"} />
              </Field>
              <div>
                <ConfirmSubmit variant="primary" size="md">
                  Salvar configurações
                </ConfirmSubmit>
              </div>
            </ActionForm>
          </CardBody>
        </Card>
          <NetworkCard key={JSON.stringify([net.chosen, net.cities, net.signupPaused, net.missing])} net={net} cities={SERVED_CITIES.map(({ slug, name }) => ({ slug, name }))} />
        </div>

        <div className="grid grid-cols-1 content-start gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="size-4 text-coral" /> Cobrança
              </CardTitle>
              <Badge tone={s.billingEnabled ? "mint" : "neutral"}>{s.billingEnabled ? "Ligada" : "Desligada"}</Badge>
            </CardHeader>
            <CardBody className="grid grid-cols-1 gap-3 text-[13px] text-fg-2">
              <Sunken className="grid grid-cols-1 gap-1.5 px-4 py-3">
                <Row label="Teste grátis" value={`${s.trialDays} dias`} />
                <Row
                  label="Aprovação de novas lojas"
                  value={verificationEnabled() ? "Agente confere" : s.requireApproval ? "Exigida" : "Automática"}
                />
              </Sunken>
              <Link href="/admin/planos" className="inline-flex items-center gap-1 font-semibold text-coral hover:underline">
                Planos e cobrança <ArrowRight className="size-3.5" />
              </Link>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span>{label}</span>
      <b className="font-semibold text-ink">{value}</b>
    </div>
  );
}
