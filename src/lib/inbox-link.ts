/** Atalho para a caixa de entrada dos provedores mais comuns (o Gmail já abre a busca pelo remetente, spam incluso) */
export function inboxFor(email: string): { label: string; href: string } | null {
  const domain = email.split("@")[1]?.trim().toLowerCase() ?? "";
  if (/^(gmail|googlemail)\.com$/.test(domain))
    return { label: "Abrir o Gmail", href: "https://mail.google.com/mail/u/0/#search/from%3Avitraa.com.br+in%3Aanywhere" };
  if (/^(outlook|hotmail|live|msn)\.com(\.br)?$/.test(domain)) return { label: "Abrir o Outlook", href: "https://outlook.live.com/mail/" };
  if (/^(yahoo|ymail)\.com(\.br)?$/.test(domain)) return { label: "Abrir o Yahoo Mail", href: "https://mail.yahoo.com/" };
  if (/^(icloud|me|mac)\.com$/.test(domain)) return { label: "Abrir o iCloud Mail", href: "https://www.icloud.com/mail" };
  if (/^(uol|bol)\.com\.br$/.test(domain)) return { label: "Abrir o UOL Mail", href: "https://email.uol.com.br/" };
  return null;
}
