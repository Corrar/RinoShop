"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { WhatsAppIcon } from "@/components/site/icons";
import type { ClassNotice } from "@/lib/lesson-pilot";
import { whatsappLink } from "@/lib/utils";
import { phoneText } from "../enrollments/desk";
import { Window } from "../addons/window";

/** Mudou o horário da turma: quem não recebe aviso do app, com a conversa pronta. O que já foi chamado fica marcado */
export function NoticesWindow({ notices, onClose }: { notices: ClassNotice[]; onClose: () => void }) {
  const [called, setCalled] = useState<string[]>([]);
  return (
    <Window title={notices.length === 1 ? "Avise 1 aluno" : `Avise ${notices.length} alunos`} note="Sem aviso do app ligado. A conversa já vai pronta." onClose={onClose}>
      <ul className="divide-y divide-line rounded-[22px] bg-card px-4 shadow-float">
        {notices.map((n) => {
          const link = whatsappLink(n.phone, n.message);
          const done = called.includes(n.enrollmentId);
          return (
            <li key={n.enrollmentId} className="flex min-h-[64px] items-center gap-3 py-2">
              <span className="min-w-0 flex-1 leading-snug [overflow-wrap:anywhere]">
                <b className="block text-[15px] font-semibold text-ink">{n.studentName}</b>
                <span className="block text-[13px] tabular-nums text-fg-2">{phoneText(n.phone)}</span>
              </span>
              {link && (
                <a
                  href={link}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Avisar ${n.studentName} no WhatsApp${done ? " de novo" : ""}`}
                  onClick={() => setCalled((c) => [...new Set([...c, n.enrollmentId])])}
                  className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border-[1.5px] border-line-2 px-4 text-[14px] font-semibold text-ink transition-colors hover:border-ink [&_svg]:size-4"
                >
                  {done ? <Check aria-hidden /> : <WhatsAppIcon className="text-[#25D366]" />} {done ? "Avisado" : "Avisar"}
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </Window>
  );
}
