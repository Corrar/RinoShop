import { formatDocument, documentKind } from "@/lib/document";
import { whatsappLink } from "@/lib/utils";

type LegalSettings = {
  platformName: string;
  legalName: string;
  legalDocument: string;
  legalCity: string;
  supportEmail: string;
  supportPhone: string;
};

const phoneText = (d: string) => d.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");

/** "Bruno … (CPF 000.000.000-00), Rinópolis/SP" — vazio enquanto o admin não preencher */
export function LegalIdentity({ s }: { s: LegalSettings }) {
  if (!s.legalName.trim()) return null;
  const kind = documentKind(s.legalDocument);
  return (
    <p>
      O {s.platformName} é mantido por <b>{s.legalName}</b>
      {kind ? ` (${kind} ${formatDocument(s.legalDocument)})` : ""}
      {s.legalCity.trim() ? `, ${s.legalCity.trim()}` : ""}, responsável pela plataforma e pelo tratamento dos dados descrito
      aqui.
    </p>
  );
}

/** Canais de contato: e-mail e WhatsApp de suporte das configurações */
export function LegalContact({ s }: { s: LegalSettings }) {
  const wa = whatsappLink(s.supportPhone, `Olá! Tenho uma dúvida sobre o ${s.platformName}.`);
  const email = s.supportEmail.trim();
  if (!email && !wa) return <>o suporte pelo app</>;
  return (
    <>
      {email && (
        <a href={`mailto:${email}`} className="font-medium text-coral hover:underline">
          {email}
        </a>
      )}
      {email && wa && " ou pelo WhatsApp "}
      {!email && wa && "o WhatsApp "}
      {wa && (
        <a href={wa} target="_blank" rel="noopener" className="font-medium text-coral hover:underline">
          {phoneText(s.supportPhone)}
        </a>
      )}
    </>
  );
}
