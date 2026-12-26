/** Convite do admin: quem já tem conta pode ter entrado com Google ou Apple e nunca ter criado senha. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InviteCard, inviteMessage } from "@/components/admin/invite-card";
import { InviteDone } from "@/components/admin/invite-form";
import type { Invite } from "@/components/admin/invite-types";

const invite = (existingAccount: boolean): Invite => ({
  url: "https://vitraa.test/entrar?next=/painel",
  expiresAt: "2026-12-26T12:00:00.000Z",
  name: "Ana Souza",
  phone: "18999990000",
  storeName: "Doces da Ana",
  storeId: "s1",
  platform: "Vitraa",
  existingAccount,
});
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const card = (i: Invite) => text(renderToStaticMarkup(createElement(InviteCard, { invite: i })));
const done = (i: Invite) => text(renderToStaticMarkup(createElement(InviteDone, { invite: i, category: null, onAgain: () => undefined })));

describe("conta que já existia", () => {
  it("nenhum texto manda usar uma senha que pode não existir", () => {
    for (const t of [inviteMessage(invite(true)), card(invite(true)), done(invite(true))]) {
      expect(t).toContain("Google, Apple ou e-mail e senha");
      expect(t).not.toMatch(/senha que (você )?já usa/);
    }
  });

  it("o link só abre o login: ninguém lê que ele cria a senha", () => {
    for (const t of [inviteMessage(invite(true)), card(invite(true)), done(invite(true))]) expect(t).not.toMatch(/cria a senha|Crie sua senha/);
  });
});

describe("conta nova", () => {
  it("o convite continua sendo o link que cria a senha", () => {
    expect(inviteMessage(invite(false))).toMatch(/Crie sua senha por este link[\s\S]*O link vale por 7 dias/);
    expect(card(invite(false))).toContain("Quem abrir cria a senha de Ana");
    expect(done(invite(false))).toContain("Quem abrir o link cria a senha");
  });
});
