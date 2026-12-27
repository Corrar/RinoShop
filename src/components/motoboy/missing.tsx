/** A frase de missingText (rules.ts), com os rótulos em destaque. Igual nas telas da loja e na do motoboy */
export const Missing = ({ text }: { text: string }) => (
  <>{text.split(/(Falta:|Não informou:)/).map((part, i) => (i % 2 ? <b key={i} className="font-semibold text-ink">{part}</b> : part))}</>
);
