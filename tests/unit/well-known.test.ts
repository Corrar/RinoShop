/** Arquivos de verificação do app nas lojas (Android TWA / iPhone) */
import { afterEach, describe, expect, it } from "vitest";
import { GET as assetlinks } from "@/app/api/well-known/assetlinks/route";
import { GET as aasa } from "@/app/api/well-known/apple-app-site-association/route";

const PRINT = Array.from({ length: 32 }, (_, i) => (i * 7 % 256).toString(16).padStart(2, "0")).join(":");

afterEach(() => {
  delete process.env.ANDROID_PACKAGE_NAME;
  delete process.env.ANDROID_CERT_SHA256;
  delete process.env.IOS_BUNDLE_ID;
  delete process.env.APPLE_TEAM_ID;
});

describe("assetlinks.json", () => {
  it("vazio sem configuração", async () => {
    expect(await assetlinks().json()).toEqual([]);
  });
  it("lista o app e as impressões válidas (ignora lixo)", async () => {
    process.env.ANDROID_PACKAGE_NAME = "br.com.vitraa.app";
    process.env.ANDROID_CERT_SHA256 = `${PRINT}, nao-e-impressao`;
    const [entry] = await assetlinks().json();
    expect(entry.target).toEqual({ namespace: "android_app", package_name: "br.com.vitraa.app", sha256_cert_fingerprints: [PRINT.toUpperCase()] });
    expect(entry.relation).toEqual(["delegate_permission/common.handle_all_urls"]);
  });
});

describe("apple-app-site-association", () => {
  it("liga time + bundle ao domínio", async () => {
    process.env.APPLE_TEAM_ID = "TEAM123456";
    process.env.IOS_BUNDLE_ID = "br.com.vitraa.app";
    const body = await aasa().json();
    expect(body.applinks.details[0].appIDs).toEqual(["TEAM123456.br.com.vitraa.app"]);
    expect(body.webcredentials.apps).toEqual(["TEAM123456.br.com.vitraa.app"]);
  });
  it("sem configuração não liga nada", async () => {
    expect((await aasa().json()).applinks.details).toEqual([]);
  });
});
