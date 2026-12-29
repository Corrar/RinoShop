"use client";

import { useEffect, useState } from "react";
import { Ambulance, Flame, Loader2, MapPin, Phone, ShieldAlert, Siren } from "lucide-react";
import { emergencyContactAction } from "@/app/motoboy/cash-actions";
import { softButton } from "@/components/motoboy/ui";
import { Window } from "@/components/painel/addons/window";
import { WhatsAppIcon } from "@/components/site/icons";
import { tile } from "@/components/motoboy-app/deliveries/tile";
import { cn, whatsappLink } from "@/lib/utils";

const NUMBERS = [
  { tel: "192", who: "SAMU", when: "Alguém ferido ou passando mal", Icon: Ambulance },
  { tel: "193", who: "Bombeiros", when: "Acidente com pessoa presa ou fogo", Icon: Flame },
  { tel: "190", who: "Polícia", when: "Assalto ou ameaça", Icon: Siren },
];
const row = "flex min-h-16 items-center gap-3 rounded-[18px] border-[1.5px] border-line-2 bg-card px-4 py-2 text-ink";

/** Os números abrem o telefone e não dependem de internet. O Vitraa não chama socorro por ninguém */
export function EmergencyButton({ className, small }: { className?: string; /** atalho do Início, ao lado dos outros */ small?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={small ? cn(tile, "text-danger-deep", className) : cn(softButton, "w-full text-danger-deep!", className)}>
        <ShieldAlert className="size-4 shrink-0" aria-hidden /> Emergência
      </button>
      {open && <EmergencyWindow onClose={() => setOpen(false)} />}
    </>
  );
}

type Contact = { name: string; phone: string };
type Spot = { state: "idle" | "busy" | "off" } | { state: "ok"; lat: number; lng: number };

function EmergencyWindow({ onClose }: { onClose: () => void }) {
  const [saved, setSaved] = useState<Contact | "loading" | "none" | "offline">("loading");
  const [spot, setSpot] = useState<Spot>({ state: "idle" });
  useEffect(() => {
    let on = true;
    emergencyContactAction().then((c) => on && setSaved(c ?? "none"), () => on && setSaved("offline"));
    return () => void (on = false);
  }, []);
  const contact = typeof saved === "object" ? saved : null;
  const locate = () => {
    if (!navigator.geolocation) return setSpot({ state: "off" });
    setSpot({ state: "busy" });
    navigator.geolocation.getCurrentPosition((p) => setSpot({ state: "ok", lat: p.coords.latitude, lng: p.coords.longitude }), () => setSpot({ state: "off" }), { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 });
  };
  const map = spot.state === "ok" ? `https://www.google.com/maps/search/?api=1&query=${spot.lat.toFixed(6)},${spot.lng.toFixed(6)}` : null;
  const wa = contact && map ? whatsappLink(contact.phone, `Preciso de ajuda. Estou aqui: ${map}`) : null;
  return (
    <Window title="Emergência" note="O Vitraa não chama socorro por você. Ligue direto:" onClose={onClose}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
        {NUMBERS.map(({ tel, who, when, Icon }) => (
          <a key={tel} href={`tel:${tel}`} className={row}>
            <Icon className="size-5 shrink-0 text-danger-deep" aria-hidden />
            <span className="min-w-0 flex-1 leading-tight">
              <b className="block text-[16px] font-semibold">Ligar {tel}, {who}</b>
              <span className="text-[13px] text-fg-2">{when}</span>
            </span>
            <Phone className="size-[18px] shrink-0 text-fg-2" aria-hidden />
          </a>
        ))}
        {contact && (
          <>
            <a href={`tel:${contact.phone}`} className={cn(row, "mt-2")}>
              <Phone className="size-5 shrink-0 text-fg-2" aria-hidden />
              <span className="min-w-0 flex-1 leading-tight">
                <b className="block text-[16px] font-semibold [overflow-wrap:anywhere]">Ligar para {contact.name}</b>
                <span className="text-[13px] text-fg-2">Seu contato de emergência</span>
              </span>
            </a>
            {wa ? (
              <a href={wa} target="_blank" rel="noopener noreferrer" className={cn(softButton, "min-h-14! w-full text-[15px]!")}>
                <WhatsAppIcon className="size-5 shrink-0 text-[#25D366]" /> Abrir o WhatsApp com a localização
              </a>
            ) : (
              <button type="button" onClick={locate} disabled={spot.state === "busy"} className={cn(softButton, "min-h-14! w-full text-[15px]!")}>
                {spot.state === "busy" ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <MapPin className="size-5 shrink-0" aria-hidden />} {spot.state === "busy" ? "Procurando onde você está…" : "Mandar onde estou"}
              </button>
            )}
          </>
        )}
        <p role="status" className="px-1 text-[13px] leading-snug text-fg-2 empty:hidden">
          {spot.state === "off" ? "Não achamos sua localização. Ligue e diga onde você está." : saved === "none" ? "Você não tem contato de emergência guardado. Quem tem cadastro na rede guarda um no Perfil." : saved === "offline" ? "Sem internet, não deu para abrir seu contato guardado. As ligações acima funcionam." : ""}
        </p>
      </div>
    </Window>
  );
}
