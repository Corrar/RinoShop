import { describe, expect, it } from "vitest";
import { bestOfSrcset, extractPage, PhotoBook } from "@/lib/link-read/extract";
import { pageText } from "@/lib/link-read/letters";

/** Separador de páginas: as amostras são inventadas, no jeito dos sites de verdade. */

const HOST = "https://pastel.exemplo.com.br/";
function read(html: string, url = HOST) {
  const book = new PhotoBook();
  return { ...extractPage(html, url, book), photos: book.list };
}
const ld = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;

describe("texto da página", () => {
  it("cartão de produto vira uma linha, com a foto na frente e o título da seção em cima", () => {
    const r = read(`<title>Pastel da Vila</title><nav><a href="/">Início</a></nav><main><h2>Past&eacute;is</h2>
      <div class="card"><img src="/fotos/carne.jpg" alt="Pastel de carne"><h3>Carne</h3><p>Com azeitona</p><span>R$ 9,00</span></div>
      <div class="card"><img src="/fotos/queijo.jpg"><h3>Queijo</h3><p>Muçarela</p><span>R$</span><span>8,50</span></div></main>`);
    expect(r.title).toBe("Pastel da Vila");
    expect(r.lines).toEqual(["# Pastéis", "[foto 1] Carne | Com azeitona | R$ 9,00", "[foto 2] Queijo | Muçarela | R$8,50"]);
    expect(r).toMatchObject({ priced: 2, list: true });
    expect(r.photos).toEqual([{ n: 1, url: `${HOST}fotos/carne.jpg`, label: "Carne" }, { n: 2, url: `${HOST}fotos/queijo.jpg`, label: "Queijo" }]);
  });
  it("tabela de preços: uma linha por serviço, mesmo sem fechar as etiquetas", () => {
    const r = read("<h1>Tabela</h1><table><tr><th>Serviço<th>Valor<tr><td>Corte<td>R$ 40,00<tr><td>Barba</td><td></td><td>R$ 30,00</td></tr></table>");
    expect(r.lines).toEqual(["# Tabela", "Serviço | Valor", "Corte | R$ 40,00", "Barba | R$ 30,00"]);
    expect(r.priced).toBe(2);
  });
  it("promoção diz o de e o por; centavos pequenos não viram outro número", () => {
    const r = read("<ul><li>Bolo <del>R$ 50,00</del> <ins>R$ 39,90</ins></li><li>Torta R$ 18<sup>90</sup></li></ul>");
    expect(r.lines[0]).toContain("de R$ 50,00");
    expect(r.lines[0]).toContain("por R$ 39,90");
    expect(r.lines[1]).toBe("Torta R$ 18,90");
  });
  it("menu, código, comentário e desenho não são texto", () => {
    const r = read(`<!-- R$ 1,00 --><style>.a{content:"R$ 2,00"}</style><script>var a = "R$ 3,00"</script><svg><text>R$ 4,00</text></svg><template>R$ 5,00</template><nav>R$ 6,00</nav><p>Coxinha R$ 7,00</p>`);
    expect(r.lines).toEqual(["Coxinha R$ 7,00"]);
  });
  it("nav que nunca fecha não some com a página", () => {
    expect(read("<nav>Início<p>Coxinha R$ 7,00</p>").lines).toContain("Coxinha R$ 7,00");
  });
  it("Latin-1, pelo servidor ou pela página", () => {
    const bytes = Buffer.from("<meta charset=iso-8859-1><p>Pão R$ 1,00</p>", "latin1");
    for (const type of ["text/html", "text/html; charset=ISO-8859-1"]) expect(read(pageText(bytes, type)).lines).toEqual(["Pão R$ 1,00"]);
    expect(pageText(Buffer.from("Pão"), "text/html; charset=nada")).toBe("Pão");
  });
  it("serviços sem preço contam como lista; texto solto não", () => {
    expect(read("<h2>Nossos serviços</h2><ul><li>Limpeza de pele<li>Peeling<li>Drenagem</ul>").list).toBe(true);
    expect(read("<h1>Quem somos</h1><p>Uma padaria de bairro.</p><p>Venha.</p>").list).toBe(false);
  });
  it("página que só se monta no aparelho não tem lista", () => {
    expect(read('<title>Pastel</title><div id="root"></div><script src="/app.js"></script>')).toMatchObject({ list: false, lines: [], photos: [] });
  });
});

describe("fotos", () => {
  it("srcset: a maior até 1600, com vírgula no endereço", () => {
    expect(bestOfSrcset("/a.jpg 400w, /b.jpg 1200w, /c.jpg 3000w")).toBe("/b.jpg");
    expect(bestOfSrcset("/c.jpg 3000w, /d.jpg 2000w")).toBe("/d.jpg");
    expect(bestOfSrcset("https://x.com/w_400,h_400/a.jpg 1x, https://x.com/w_800,h_800/a.jpg 2x")).toBe("https://x.com/w_800,h_800/a.jpg");
    expect(bestOfSrcset("")).toBeUndefined();
  });
  it("foto que carrega depois: data-src, fundo e a cópia do noscript, uma vez só", () => {
    const r = read(`<div><img src="data:image/gif;base64,AA" data-src="/1.jpg"></div><div style="background-image:url(&quot;/2.jpg&quot;)"></div>
      <div><img src="data:image/gif;base64,AA"><noscript><img src="/3.jpg"></noscript></div><div><img src="/4.jpg"><noscript><img src="/4-grande.jpg"></noscript></div>`);
    expect(r.photos.map((p) => p.url)).toEqual([1, 2, 3, 4].map((n) => `${HOST}${n}.jpg`));
  });
  it("logo, ícone, pixel e endereço estranho ficam fora; a mesma foto tem um número só", () => {
    const r = read(`<img src="/logo.png"><img class="site-logo" src="/a.jpg"><img src="/b.svg"><img src="/c.jpg" width="1" height="1"><img src="/d.jpg" alt="WhatsApp"><img src="javascript:x"><img src="http://a:b@x.com/e.jpg">
      <p><img src="/bolo.jpg" alt="Bolo"></p><p><img src="/bolo.jpg#x"></p>`);
    expect(r.photos).toEqual([{ n: 1, url: `${HOST}bolo.jpg`, label: "Bolo" }]);
  });
  it("a capa só entra quando a página já mostra algo", () => {
    const og = '<meta property="og:image" content="/capa.jpg">';
    expect(read(og).photos).toEqual([]);
    expect(read(`${og}<p>Bolo R$ 9,00</p>`).photos.map((p) => p.url)).toEqual([`${HOST}capa.jpg`]);
  });
});

describe("dados da página", () => {
  it("cardápio em JSON-LD: seção, descrição, preço e foto", () => {
    const r = read(ld({ "@type": "Menu", name: "Cardápio", hasMenuSection: [{ "@type": "MenuSection", name: "Lanches", hasMenuItem: [
      { "@type": "MenuItem", name: "X-Salada", description: "Com alface", image: "/x.jpg", offers: { "@type": "Offer", price: "22.50", priceCurrency: "BRL" } },
      { "@type": "MenuItem", name: "X-Bacon", offers: [{ price: 25.9 }] },
    ] }] }));
    expect(r.lines).toEqual(["# Lanches", "[foto 1] X-Salada | Com alface | R$ 22,50", "X-Bacon | R$ 25,90"]);
  });
  it("produto e catálogo de serviços", () => {
    expect(read(ld({ "@graph": [{ "@type": "Product", name: "Vela", offers: { lowPrice: "30.00" }, review: [{ name: "Ana", price: 1 }] }] })).lines).toEqual(["Vela | R$ 30,00"]);
    expect(read(ld({ "@type": "OfferCatalog", name: "Unhas", itemListElement: [{ "@type": "Offer", price: "45.00", itemOffered: { "@type": "Service", name: "Manicure" } }] })).lines).toEqual(["# Unhas", "Manicure | R$ 45,00"]);
  });
  it("__NEXT_DATA__ e parecidos: itens com nome e preço, e os adicionais embaixo do item", () => {
    const data = { props: { loja: { nome: "Pastel", categorias: [{ nome: "Pastéis", produtos: [{ nome: "Carne", descricao: "Com ovo", preco: 9.5, imagem: "https://cdn.exemplo.com.br/c.jpg", adicionais: [{ nome: "Queijo extra", preco: 2.5 }] }, { nome: "Queijo", preco: 8.5 }] }] } } };
    const want = ["# Pastéis", "[foto 1] Carne | Com ovo | R$ 9,50", "opção: Queijo extra | R$ 2,50", "Queijo | R$ 8,50"];
    expect(read(`<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>`).lines).toEqual(want);
    expect(read(`<script>window.__ESTADO__ = ${JSON.stringify(data)}; iniciar();</script>`).lines).toEqual(want);
    const flight = `1:${JSON.stringify(["$", "div", null, data])}\n`;
    expect(read([flight.slice(0, 60), flight.slice(60)].map((p) => `<script>self.__next_f.push(${JSON.stringify([1, p])})</script>`).join("")).lines).toEqual(want);
  });
  it("preço inteiro alto pode ser centavos: a linha mostra os dois e a loja decide", () => {
    const items = (list: number[]) => read(`<script type="application/json">${JSON.stringify({ itens: list.map((price, i) => ({ name: `Item ${i}`, price })) })}</script>`).lines.slice(-list.length);
    expect(items([1890, 2500])[0]).toBe("Item 0 | preço incerto: R$ 18,90 ou R$ 1890,00");
    expect(items([18, 25])[0]).toBe("Item 0 | R$ 18,00");
  });
  it("os dados não trocam a página que já mostra os preços", () => {
    expect(read(`<p>Bolo R$ 9,00</p>${ld({ "@type": "Product", name: "Outro", offers: { price: "1.00" } })}`).lines).toEqual(["Bolo R$ 9,00"]);
  });
  it("JSON quebrado não derruba a leitura", () => {
    expect(read(`<script type="application/ld+json">{"price": </script><script>x = {"price": [</script><p>Bolo R$ 9,00</p>`).lines).toEqual(["Bolo R$ 9,00"]);
  });
});

describe("outras páginas", () => {
  it("só do mesmo site, a melhor primeiro; PDF e imagem do cardápio à parte", () => {
    const r = read(`<nav><a href="/galeria">Galeria</a><a href="/cardapio">Cardápio</a><a href="/">Início</a><a href="/conta/login">Entrar</a><a href="/blog/cardapio">Blog</a></nav>
      <a href="https://www.pastel.exemplo.com.br/produtos">Produtos</a><a href="https://outro.com.br/cardapio">Cardápio</a><a href="/arquivo.pdf">Contrato</a><a href="/c.pdf">Ver cardápio</a><img src="/cardapio-1.jpg">`);
    expect(r.links).toEqual([`${HOST}cardapio`, "https://www.pastel.exemplo.com.br/produtos", `${HOST}galeria`]);
    expect(r.pdfs).toEqual([`${HOST}c.pdf`, `${HOST}arquivo.pdf`]);
    expect(r.menus).toEqual([`${HOST}cardapio-1.jpg`]);
  });
});

describe("página hostil", () => {
  it("nenhuma trava a leitura", () => {
    const many = (s: string, n = 1_000_000) => s.repeat(Math.ceil(n / s.length));
    for (const html of [
      many("<"), many("<a "), many("<a href='"), many("<div>"), many("</div>"), many("<i>a</i>"), many("<i> </i>"), many("|"), `a${many("|")}b`, `a${many("<td></td>")}b`, many("&"), many("&#"), many("<!--"), many("<script>"), many("<nav>"),
      many("<ins>1 </ins>"), many(" "), many("R$ "), many("1."), many("1.234"), many("[foto 1]"), many("<li><img src=a.jpg>1,00"), `<img srcset="${many("a,")}">`, many(`<p style="${"url(".repeat(1200)}">`), `<script>${many("={[", 1_000_000)} price</script>`,
      `<script>{"price":${many("[", 200_000)}</script>`, `<script>${many("= ")} price</script>`, many("<h1>a<br>"), many("<title>"), many("<a href=/cardapio>x"),
    ]) {
      const at = performance.now();
      read(html);
      expect(performance.now() - at, html.slice(0, 40)).toBeLessThan(3_000);
    }
  }, 60_000);
});
