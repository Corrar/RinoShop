/**
 * BR Code (PIX copia-e-cola) estático, formato EMV com CRC16-CCITT.
 * Puro (sem banco): usado nos pagamentos do Vitraa e no Pix da loja dentro do pedido.
 */
const emv = (id: string, value: string) => `${id}${String(value.length).padStart(2, "0")}${value}`;

function crc16(payload: string) {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(payload)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

const ascii = (s: string, max: number) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9 .\-]/g, "")
    .slice(0, max)
    .trim() || "VITRAA";

export function buildPixPayload({
  key,
  amount,
  txid,
  merchantName = "VITRAA",
  city = "RINOPOLIS",
  info,
}: {
  key: string;
  /** centavos; null = sem valor (o app do banco pede o valor) */
  amount: number | null;
  txid: string;
  merchantName?: string;
  city?: string;
  info?: string;
}) {
  const base = emv("00", "br.gov.bcb.pix") + emv("01", key);
  const withInfo = info ? base + emv("02", ascii(info, 40)) : base;
  // o campo 26 cabe em até 99 caracteres: com chave longa a descrição sai e a chave fica inteira
  const account = withInfo.length <= 99 ? withInfo : base;
  const body =
    emv("00", "01") +
    emv("26", account) +
    emv("52", "0000") +
    emv("53", "986") +
    (amount === null ? "" : emv("54", (amount / 100).toFixed(2))) +
    emv("58", "BR") +
    emv("59", ascii(merchantName, 25)) +
    emv("60", ascii(city, 15)) +
    emv("62", emv("05", txid.replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***")) +
    "6304";
  return body + crc16(body);
}

