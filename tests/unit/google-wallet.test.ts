import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exportPKCS8, exportSPKI, generateKeyPair, importSPKI, jwtVerify } from "jose";
import {
  buildClass,
  buildObject,
  resetWalletToken,
  saveUrl,
  walletClassId,
  walletEnabled,
  walletObjectId,
  walletOpenTo,
  walletPublic,
  walletRequest,
  type WalletCard,
  type WalletStore,
} from "@/lib/google-wallet";

const ISSUER = "3388000000012345678";
/** cópia solta (JSON) para olhar campos fundos sem tipar tudo */
const json = (v: unknown) => JSON.parse(JSON.stringify(v));
const EMAIL = "wallet@vitraa-teste.iam.gserviceaccount.com";
let publicPem = "";

beforeEach(async () => {
  // chave gerada aqui, só para o teste (nunca a de verdade)
  const { privateKey, publicKey } = await generateKeyPair("RS256", { extractable: true });
  publicPem = await exportSPKI(publicKey);
  vi.stubEnv("GOOGLE_WALLET_ISSUER_ID", ISSUER);
  vi.stubEnv("GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL", EMAIL);
  // como fica numa variável de ambiente de uma linha só
  vi.stubEnv("GOOGLE_WALLET_PRIVATE_KEY", (await exportPKCS8(privateKey)).replace(/\n/g, "\\n"));
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://vitraa.com.br");
  resetWalletToken();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const store: WalletStore = {
  id: "s1",
  name: "Doceria da Ana",
  programName: "Clube da Doceria",
  logoUrl: "https://vitraa.com.br/api/uploads/logo.webp",
  color: "#D64D7C",
  paused: false,
  storeUrl: "https://vitraa.com.br/loja/doceria-da-ana",
  location: null,
};
const card: WalletCard = {
  id: "c1",
  storeId: "s1",
  firstName: "Marina",
  stamps: 5,
  goal: 8,
  rewards: 0,
  rewardLine: "1 Bolo de pote de ninho",
  progressLine: "Faltam 3 compras para ganhar 1 Bolo de pote de ninho",
  rulesLine: "A cada 8 compras, ganhe 1 Bolo de pote de ninho.",
  heroUrl: "https://vitraa.com.br/api/wallet/stamps/abc.png",
  storeUrl: "https://vitraa.com.br/loja/doceria-da-ana",
  active: true,
};

describe("walletEnabled", () => {
  it("liga só com as 3 variáveis", () => {
    expect(walletEnabled()).toBe(true);
    for (const name of ["GOOGLE_WALLET_ISSUER_ID", "GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL", "GOOGLE_WALLET_PRIVATE_KEY"]) {
      vi.stubEnv(name, "");
      expect(walletEnabled()).toBe(false);
      vi.stubEnv(name, "x");
    }
  });
});

describe("walletOpenTo (modo de demonstração)", () => {
  it("sem GOOGLE_WALLET_PUBLIC=1 só o admin vê; com ele, todo mundo", () => {
    expect(walletPublic()).toBe(false);
    expect(walletOpenTo("ADMIN")).toBe(true);
    expect(walletOpenTo("CUSTOMER")).toBe(false);
    expect(walletOpenTo("MERCHANT")).toBe(false);
    expect(walletOpenTo(undefined)).toBe(false);
    vi.stubEnv("GOOGLE_WALLET_PUBLIC", "1");
    expect(walletPublic()).toBe(true);
    expect(walletOpenTo("CUSTOMER")).toBe(true);
    expect(walletOpenTo(undefined)).toBe(true);
  });

  it("sem as 3 variáveis ninguém vê, nem o admin", () => {
    vi.stubEnv("GOOGLE_WALLET_PUBLIC", "1");
    vi.stubEnv("GOOGLE_WALLET_PRIVATE_KEY", "");
    expect(walletOpenTo("ADMIN")).toBe(false);
    expect(walletOpenTo("CUSTOMER")).toBe(false);
  });
});

describe("ids", () => {
  it("classe por loja e objeto por cartão, com o emissor na frente", () => {
    expect(walletClassId("s1")).toBe(`${ISSUER}.store-s1`);
    expect(walletObjectId("c1")).toBe(`${ISSUER}.card-c1`);
  });
});

describe("buildClass", () => {
  it("monta a classe da loja", () => {
    const c = json(buildClass(store));
    expect(c).toMatchObject({
      id: walletClassId("s1"),
      issuerName: "Doceria da Ana",
      programName: "Clube da Doceria",
      programLogo: { sourceUri: { uri: store.logoUrl } },
      hexBackgroundColor: "#D64D7C",
      reviewStatus: "UNDER_REVIEW",
    });
    expect(JSON.stringify(c.messages ?? [])).not.toContain("Programa pausado");
  });
  it("loja pausou: avisa na classe, no alto dos detalhes", () => {
    const c = json(buildClass({ ...store, paused: true }));
    expect(c.messages[0].body).toBe("Programa pausado pela loja");
    expect(c.textModulesData[0]).toMatchObject({ id: "aviso", body: "Programa pausado pela loja" });
    expect(c.classTemplateInfo.detailsTemplateOverride.detailsItemInfos[0].item.firstValue.fields[0].fieldPath).toBe("class.textModulesData['aviso']");
    expect(json(buildClass(store)).textModulesData).toEqual([]);
  });
  it("todo campo que o cartão mostra existe, e nenhum aparece duas vezes", () => {
    for (const paused of [false, true]) {
      const c = json(buildClass({ ...store, paused }));
      const o = json(buildObject(card));
      const paths = [...JSON.stringify(c.classTemplateInfo).matchAll(/"fieldPath":"(object|class)\.(\w+)(?:\.(uris))?\['(\w+)'\]"/g)];
      expect(paths.length).toBe(JSON.stringify(c.classTemplateInfo).split("fieldPath").length - 1);
      expect(new Set(paths.map((p) => p[0])).size).toBe(paths.length);
      for (const [, where, mod, uris, id] of paths) {
        const box = (where === "class" ? c : o)[mod];
        expect((uris ? box.uris : box).some((x: { id: string }) => x.id === id), `${where}.${mod}.${id}`).toBe(true);
      }
    }
  });
  it("aviso perto da loja: manda o ponto da loja; sem ponto ou pausada, manda a lista vazia (apaga o que havia)", () => {
    const location = { lat: -21.7241, lng: -50.71986 };
    expect(json(buildClass({ ...store, location })).merchantLocations).toEqual([{ latitude: -21.7241, longitude: -50.71986 }]);
    expect(json(buildClass({ ...store, location: null })).merchantLocations).toEqual([]);
    expect(json(buildClass({ ...store, location, paused: true })).merchantLocations).toEqual([]);
  });
});

describe("buildObject", () => {
  it("monta o cartão do cliente sem dado pessoal além do primeiro nome", () => {
    const o = json(buildObject(card));
    expect(o).toMatchObject({
      id: walletObjectId("c1"),
      classId: walletClassId("s1"),
      state: "ACTIVE",
      accountName: "Marina",
      loyaltyPoints: { label: "Selos", balance: { string: "5 de 8" } },
      secondaryLoyaltyPoints: { label: "Prêmios", balance: { string: "0" } },
      heroImage: { sourceUri: { uri: card.heroUrl } },
    });
    expect(o.textModulesData).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ header: "Prêmio", body: card.rewardLine }),
        expect.objectContaining({ header: "Seu progresso", body: card.progressLine }),
        expect.objectContaining({ header: "Como funciona", body: card.rulesLine }),
      ]),
    );
    expect(o.linksModuleData.uris[0]).toMatchObject({ uri: card.storeUrl, description: "Fazer pedido no Vitraa" });
    expect(JSON.stringify(o)).not.toMatch(/@|\+55|Souza/);
  });
  it("prêmio guardado: o cartão diz que está liberado", () => {
    const t = json(buildObject({ ...card, stamps: 1, rewards: 2 })).textModulesData;
    expect(t.find((x: { id: string }) => x.id === "selos").body).toBe("8 de 8");
    expect(t.find((x: { id: string }) => x.id === "premio")).toMatchObject({ header: "2 prêmios liberados", body: card.rewardLine });
  });
  it("cartão encerrado fica inativo", () => {
    expect(json(buildObject({ ...card, active: false })).state).toBe("INACTIVE");
  });
});

describe("saveUrl", () => {
  it("assina o JWT de salvar na carteira", async () => {
    const url = await saveUrl(["x.card-1"]);
    expect(url.startsWith("https://pay.google.com/gp/v/save/")).toBe(true);
    const jwt = url.slice("https://pay.google.com/gp/v/save/".length);
    const { payload } = await jwtVerify(jwt, await importSPKI(publicPem, "RS256"), { audience: "google" });
    expect(payload).toMatchObject({ iss: EMAIL, aud: "google", typ: "savetowallet" });
    expect(json(payload.payload).loyaltyObjects[0].id).toBe("x.card-1");
    expect(payload.origins).toContain("https://vitraa.com.br");
  });
});

describe("walletRequest", () => {
  it("pede o token uma vez para duas chamadas seguidas", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push(url);
        if (url === "https://oauth2.googleapis.com/token")
          return new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }), { status: 200 });
        expect(new Headers(init?.headers).get("authorization")).toBe("Bearer tok");
        return new Response(JSON.stringify({ id: "ok" }), { status: 200 });
      }),
    );
    const a = await walletRequest("GET", "/loyaltyClass/x");
    const b = await walletRequest("POST", "/loyaltyObject", { id: "y" });
    expect(a).toEqual({ status: 200, json: { id: "ok" } });
    expect(b.status).toBe(200);
    expect(calls.filter((u) => u.includes("oauth2")).length).toBe(1);
    expect(calls).toContain("https://walletobjects.googleapis.com/walletobjects/v1/loyaltyObject");
  });
});
