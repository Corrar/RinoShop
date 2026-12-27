import type { PrinterModel } from "./models";

/* Catálogo conferido em 27/12/2026 nas fichas e manuais dos fabricantes, em projetos abertos e no ACBr.
 * Nenhum modelo foi testado por nós no papel. Quem tem os comandos e o Bluetooth, mas nenhuma prova de que
 * imprime a imagem que o painel manda, entra com `untested`. Na dúvida maior, fica como não compatível. */

type Yes = Pick<PrinterModel, "about"> & Partial<Omit<PrinterModel, "id" | "brand" | "name">>;
const both = (id: string, brand: string, name: string, m: Yes): PrinterModel => ({ id, brand, name, kind: "roll", width: 58, dpi: 203, lang: "escpos", cut: false, link: "spp", ok: "android", also: [], ...m });
const label = (id: string, brand: string, name: string, m: Yes) => both(id, brand, name, { kind: "label", width: 110, lang: "tspl", ...m });
/** Porta serial de verdade ou cabo USB que cria uma (VCOM): só no computador. A de cupom também imprime pelo cabo USB comum */
const pc = (id: string, brand: string, name: string, m: Yes) => both(id, brand, name, { width: 80, cut: true, link: "com", ok: "pc", usb: m.kind !== "label", ...m });
/** Só cabo USB: direto no Android (adaptador OTG); no Windows, pelo driver dela */
const cable = (id: string, brand: string, name: string, m: Yes) => both(id, brand, name, { width: 80, cut: true, link: "usb", untested: true, ...m });
const no = (id: string, brand: string, name: string, about: string, why: string, also: string[] = [], kind: PrinterModel["kind"] = "roll"): PrinterModel => ({ id, brand, name, about, why, also, kind, width: 80, dpi: 203, lang: kind === "roll" ? "escpos" : "tspl", cut: false, link: null, ok: "no" });

/* Cabo serial de verdade: a velocidade da porta tem de ser a mesma dos dois lados, e ninguém conferiu a de cada uma */
const SERIAL = { setup: "Aqui é o cabo serial, não o USB. Se o teste sair com símbolos ou não sair, mude a velocidade em Ajustes finos, no fim da página.", untested: true };
const VCOM = "No USB, ligue antes o modo porta serial (VCOM) no programa do fabricante.";
/* 180 pontos por polegada: 512 pontos de largura no papel de 80 mm, e não 576. A margem maior faz caber */
const DOTS_512 = { margin: 8, untested: true };

const USB = "Só liga por cabo USB ou rede, e ainda não confirmamos se imprime pelo app.";
const OWN = "Só entende o aplicativo da própria marca.";
const LANG = "Usa comandos que o app ainda não envia.";
const INSIDE = "A impressora é interna e só imprime pelos aplicativos da maquininha.";
const SHEET = "É impressora de folha, não de cupom ou etiqueta.";
const DOUBT = "Tem Bluetooth, mas ainda não confirmamos se imprime pelo app.";

export const PRINTER_MODELS: readonly PrinterModel[] = [
  // Cupom com Bluetooth: celular e computador
  both("mtp-ii", "Goojprt", "MTP-II", { about: "Cupom de 58 mm, portátil, com bateria", also: ["mtp2", "mpt-ii", "mpt2", "mini impressora bluetooth 58mm", "impressora termica portatil", "ourotec", "generica"] }),
  both("goojprt-pt-210", "Goojprt", "PT-210", { about: "Cupom de 58 mm, portátil, com bateria", also: ["gooprt", "goojprint", "mini impressora bluetooth"] }),
  both("mtp-3", "Goojprt", "MTP-3", { about: "Cupom de 80 mm, portátil, com bateria", width: 80, also: ["mpt-3", "mpt-iii", "impressora portatil 80mm bluetooth", "generica"] }),
  both("epson-tm-p20ii", "Epson", "TM-P20II", { about: "Cupom de 58 mm, portátil, com bateria", only: "Só a versão com Bluetooth", also: ["mobilink", "p20"] }),
  both("epson-tm-p80ii", "Epson", "TM-P80II", { about: "Cupom de 80 mm, portátil, com bateria", width: 80, only: "Só a versão com Bluetooth", also: ["mobilink", "p80"] }),
  both("epson-tm-m30iii", "Epson", "TM-m30III", { about: "Cupom de 80 mm, de mesa, com corte automático", width: 80, cut: true, only: "Só a versão com Bluetooth", also: ["m30", "tmm30"] }),
  both("epson-tm-m30", "Epson", "TM-m30", { about: "Cupom de 80 mm, de mesa, com corte automático", width: 80, cut: true, only: "Só a versão com Bluetooth", also: ["m30", "tmm30"] }),
  both("leopardo-a7", "Leopardo", "A7", { about: "Cupom de 80 mm, portátil, com bateria", width: 80, also: ["mpt-iii"] }),
  both("goldensky-gs-jp58h-bt", "Goldensky", "GS-JP58H-BT", { about: "Cupom de 58 mm, de mesa, corte manual", only: "Só a versão com Bluetooth", also: ["golden sky", "jp58"] }),
  both("goldensky-gs-pt260", "Goldensky", "GS-PT260 e GS-MTP265", { about: "Cupom de 58 mm, portátil, com bateria", also: ["golden sky", "pt260", "mtp265"] }),
  both("elgin-rm22", "Elgin", "RM22", { about: "Cupom de 58 mm, portátil, com bateria", untested: true }),
  both("tomate-mti-773", "Tomate", "MTI-773", { about: "Cupom de 58 mm, portátil, com bateria", untested: true, also: ["mini impressora tomate"] }),
  both("goldensky-gs-zj80m-ub", "Goldensky", "GS-ZJ80M-UB", { about: "Cupom de 80 mm, de mesa, com corte automático", width: 80, cut: true, only: "Só o código que termina em UB", untested: true, also: ["golden sky", "zj80"] }),
  both("goldensky-gs-t80ebt", "Goldensky", "GS-T80EBT, FJ80-UB e JP80-UB", { about: "Cupom de 80 mm, de mesa", width: 80, only: "Só o código que termina em EBT ou UB", untested: true, also: ["golden sky", "t80", "fj80", "jp80"] }),
  both("zebra-zq220-plus", "Zebra", "ZQ220 Plus", { about: "Cupom de até 80 mm, portátil, com bateria", width: 80, untested: true, also: ["zq220"] }),
  both("detonger-dp30", "Detonger", "DP30", { about: "Cupom de até 80 mm, portátil, com bateria", width: 80, untested: true }),

  // Etiqueta com Bluetooth: celular e computador
  label("xprinter-xp-420b", "Xprinter", "XP-420B", { about: "Etiqueta de até 110 mm, de mesa, sem fita", only: "Só a versão com Bluetooth", also: ["xp420", "x printer", "etiqueta mercado livre shopee envio"] }),
  label("xprinter-xp-470b", "Xprinter", "XP-470B", { about: "Etiqueta de até 110 mm, de mesa, sem fita", only: "Só a versão com Bluetooth", also: ["xp470", "x printer", "etiqueta envio"] }),
  label("goldensky-gs-9220b", "Goldensky", "GS-9220B", { about: "Etiqueta de até 110 mm, de mesa, sem fita", only: "Só o código que termina em B", also: ["golden sky", "etiqueta envio"] }),
  label("goldensky-gs-9260bp", "Goldensky", "GS-9260BP", { about: "Etiqueta de até 110 mm, de mesa, sem fita", only: "Só o código que termina em BP", also: ["golden sky", "etiqueta envio"] }),
  label("munbyn-rw402b", "Munbyn", "RealWriter 402B", { about: "Etiqueta de até 109 mm, de mesa, sem fita", width: 109, only: "Só a versão com Bluetooth", also: ["rw402b", "munbin"] }),
  label("tsc-te200", "TSC", "TE200", { about: "Etiqueta de até 112 mm, de mesa, com ou sem fita", width: 112, only: "Só a versão com Bluetooth" }),
  label("tsc-da210", "TSC", "DA210", { about: "Etiqueta de até 112 mm, de mesa, sem fita", width: 112, only: "Só a versão com Bluetooth" }),
  label("tsc-alpha-30l", "TSC", "Alpha-30L e Alpha-40L", { about: "Etiqueta de até 72 mm ou 104 mm, portátil, com bateria", width: 72, only: "Só a versão com Bluetooth" }),
  label("xprinter-xp-365b", "Xprinter", "XP-365B", { about: "Etiqueta de até 80 mm, de mesa, sem fita", width: 80, only: "Só a versão com Bluetooth", untested: true, also: ["xp365", "x printer"] }),
  label("xprinter-xp-p323b", "Xprinter", "XP-P323B", { about: "Etiqueta de até 76 mm, portátil, com bateria", width: 76, only: "Só a versão com Bluetooth", untested: true, also: ["p323", "x printer"] }),

  // Só no computador, pela porta serial
  pc("elgin-i9", "Elgin", "i9", { about: "Cupom de 80 mm, de mesa, com corte automático", ...SERIAL, also: ["i9 full", "bematech i9"] }),
  pc("elgin-i8", "Elgin", "i8", { about: "Cupom de 80 mm, de mesa, com corte automático", ...SERIAL, also: ["i8 full"] }),
  pc("elgin-i7", "Elgin", "i7", { about: "Cupom de 80 mm, de mesa, corte manual", cut: false, setup: "Ligue o modo Serial Virtual: com a tampa aberta, ligue segurando o botão Avanço por 10 segundos." }),
  pc("bematech-mp-4200-th", "Bematech", "MP-4200 TH", { about: "Cupom de 80 mm, de mesa, com corte automático", usb: false, setup: "Instale o driver da Bematech que cria a porta serial e deixe a impressora em modo ESC/POS." }),
  pc("bematech-mp-4200-hs", "Bematech", "MP-4200 HS", { about: "Cupom de 80 mm, de mesa, com corte automático", ...SERIAL }),
  pc("bematech-mp-2800-th", "Bematech", "MP-2800 TH", { about: "Cupom de 80 mm, de mesa, com corte automático", setup: VCOM }),
  pc("epson-tm-t20x", "Epson", "TM-T20X", { about: "Cupom de 80 mm, de mesa, com corte automático", ...SERIAL, also: ["t20x-ii", "tmt20x"] }),
  pc("epson-tm-t20", "Epson", "TM-T20", { about: "Cupom de 80 mm, de mesa, com corte automático", ...SERIAL, also: ["tmt20"] }),
  pc("epson-tm-t88vii", "Epson", "TM-T88VII", { about: "Cupom de 80 mm, de mesa, com corte automático", ...DOTS_512, ...SERIAL, also: ["t88"] }),
  pc("epson-tm-t88v", "Epson", "TM-T88V", { about: "Cupom de 80 mm, de mesa, com corte automático", ...DOTS_512, ...SERIAL, also: ["t88"] }),
  pc("tanca-tp-650", "Tanca", "TP-650", { about: "Cupom de 80 mm, de mesa, com corte automático", setup: VCOM }),
  pc("tanca-tp-620", "Tanca", "TP-620+", { about: "Cupom de 80 mm, de mesa, com corte automático", setup: "Ligue o modo porta serial: botão Emular COM no Tanca Printer Tool." }),
  pc("tanca-tp-550", "Tanca", "TP-550", { about: "Cupom de 80 mm, de mesa, com corte automático", setup: "Ligue o modo porta serial (VCOM) no Tanca Printer Tool." }),
  pc("sweda-si-300", "Sweda", "SI-300S", { about: "Cupom de 80 mm, de mesa, com corte automático", ...DOTS_512, only: "Só as SI-300, 300S e 300X", setup: "No USB, ligue a chave 8 (VCOM) embaixo dela.", also: ["si-300x", "si300"] }),
  pc("gertec-g250", "Gertec", "G250", { about: "Cupom de 80 mm, de mesa, com corte automático", setup: VCOM, also: ["g250w"] }),
  pc("gertec-gt300", "Gertec", "GT300", { about: "Cupom de 80 mm, de mesa, com corte automático", setup: VCOM }),
  pc("jetway-jp-800", "Jetway", "JP-800", { about: "Cupom de 80 mm, de mesa, com corte automático", ...SERIAL }),
  pc("dimep-d-print-250", "Dimep", "D-Print 250", { about: "Cupom de 80 mm, de mesa, com corte automático" }),
  pc("waytec-wp-100", "Waytec", "WP-100", { about: "Cupom de 80 mm, de mesa, com corte automático", setup: VCOM }),
  pc("leopardo-a8", "Leopardo", "A8", { about: "Cupom de 58 mm, portátil, com bateria", width: 58, cut: false, usb: false, untested: true }),
  pc("tsc-ttp-244", "TSC", "TTP-244 Pro", { about: "Etiqueta de até 112 mm, de mesa, com ou sem fita", kind: "label", lang: "tspl", width: 112, cut: false, ...SERIAL, also: ["ttp-244ce", "tdp-244"] }),
  pc("tsc-te210", "TSC", "TE210 e DA220", { about: "Etiqueta de até 112 mm, de mesa", kind: "label", lang: "tspl", width: 112, cut: false, ...SERIAL }),
  pc("bematech-lb-1000", "Bematech", "LB-1000", { about: "Etiqueta de até 112 mm, de mesa, com ou sem fita", kind: "label", lang: "tspl", width: 112, cut: false, ...SERIAL }),
  pc("elgin-tt042", "Elgin", "TT042", { about: "Etiqueta de até 112 mm, industrial", kind: "label", lang: "tspl", width: 112, cut: false, ...SERIAL, also: ["tt042 plus"] }),
  pc("elgin-l42-dt", "Elgin", "L42 DT", { about: "Etiqueta de até 112 mm, de mesa, sem fita", kind: "label", lang: "tspl", width: 112, cut: false, ...SERIAL }),

  // Só cabo USB
  cable("oasis-oia-8371", "Oásis", "OIA-8371", { about: "Cupom de 80 mm, de mesa, com corte automático", also: ["oasis market", "oia8371", "oia 8370"] }),
  cable("elgin-i7-plus", "Elgin", "i7 Plus", { about: "Cupom de 80 mm, de mesa, com corte automático", also: ["i7+"] }),
  cable("controlid-print-id", "Control iD", "Print iD", { about: "Cupom de 80 mm, de mesa, com corte automático", also: ["print id touch", "controlid"] }),
  cable("jetway-jp-500", "Jetway", "JP-500", { about: "Cupom de 80 mm, de mesa", cut: false }),
  cable("dimep-d-print-dual", "Dimep", "D-Print Dual", { about: "Cupom de 80 mm, de mesa, com corte automático" }),
  cable("c3tech-it-100", "C3Tech", "IT-100", { about: "Cupom de 80 mm, de mesa, com corte automático", also: ["c3 tech"] }),
  cable("knup-kp-im607", "Knup", "KP-IM607", { about: "Cupom de 58 mm, de mesa", width: 58, cut: false }),

  // Cupom que não conecta
  no("bematech-mp-100s-th", "Bematech", "MP-100S TH", "Cupom de 80 mm, de mesa, corte manual", USB),
  no("bematech-mp-4000-th", "Bematech", "MP-4000 TH", "Cupom de 80 mm, de mesa, modelo antigo", "Ainda não confirmamos se ela imprime pelo app."),
  no("bematech-pp-10", "Bematech", "PP-10", "Cupom de 58 mm, portátil, com bateria", LANG, ["pp10b"]),
  no("daruma-dr700", "Daruma", "DR700 e DR800", "Cupom de 80 mm, de mesa", LANG, ["dr-700", "dr-800"]),
  no("daruma-drm-380", "Daruma", "DRM-380", "Cupom de 80 mm, portátil, com bateria", LANG),
  no("perto-pertoprinter", "Perto", "PertoPrinter", "Cupom de 80 mm, de mesa", USB),
  no("diebold-im453h", "Diebold", "IM453H", "Cupom de mesa, comum de segunda mão", LANG, ["mecaf"]),
  no("knup-kp-1025", "Knup", "KP-1025", "Cupom de 58 mm, portátil, com bateria", DOUBT, ["mini impressora knup"]),
  no("knup-kp-1020", "Knup", "KP-1020", "Cupom de 58 mm, portátil", DOUBT, ["mini impressora knup"]),
  no("leopardo-mxr", "Leopardo", "MXR", "Cupom de 58 mm, portátil, com bateria", DOUBT),
  no("leopardo-xr", "Leopardo", "XR", "Cupom de 80 mm, portátil, com bateria", DOUBT),
  no("exbom-p80-bt", "Exbom", "ITF-P80HBT", "Cupom de 80 mm, portátil, com bateria", DOUBT, ["imp-tmp80abt"]),
  no("datecs-dpp-250", "Datecs", "DPP-250 e DPP-350", "Cupom de 58 ou 80 mm, portátil", LANG),
  no("zebra-imz", "Zebra", "iMZ220 e iMZ320", "Cupom de 50 ou 76 mm, portátil", LANG),
  no("zebra-zq300-plus", "Zebra", "ZQ310 Plus e ZQ320 Plus", "Cupom de 58 ou 80 mm, portátil", LANG),
  no("peripage-a6", "Peripage", "A6", "Mini impressora de bolso para fotos e notas", OWN, ["peri page", "mini impressora de foto"]),
  no("phomemo-m02", "Phomemo", "M02 e T02", "Mini impressora de bolso para fotos e notas", OWN, ["fomemo", "mini impressora"]),
  no("mini-gatinho", "Genérica", "Mini de gatinho", "Mini impressora de 57 mm, comum em marketplace", OWN, ["cat printer", "gb01", "gb02", "gb03", "gt01", "mx05", "mx06", "mx10", "mini impressora infantil"]),

  // Etiqueta que não conecta
  no("elgin-l42-pro", "Elgin", "L42 Pro", "Etiqueta de até 111 mm, de mesa, com ou sem fita", LANG, ["l42 pro full"], "label"),
  no("argox-os-214", "Argox", "OS-214 plus e OS-2140", "Etiqueta de até 110 mm, de mesa, com ou sem fita", LANG, ["os2140"], "label"),
  no("argox-o4-250", "Argox", "O4-250", "Etiqueta de até 110 mm, de mesa, com ou sem fita", LANG, [], "label"),
  no("zebra-zd220", "Zebra", "ZD220 e ZD230", "Etiqueta de até 112 mm, de mesa", LANG, ["gc420t"], "label"),
  no("honeywell-pc42t", "Honeywell", "PC42t", "Etiqueta de até 110 mm, de mesa", LANG, ["pc42d"], "label"),
  no("goldensky-gs-9220", "Goldensky", "GS-9220 e GS-9260", "Etiqueta de até 110 mm, de mesa, sem Bluetooth", USB, ["golden sky", "gs-9250", "gs-422b"], "label"),
  no("knup-kp-im604", "Knup", "KP-IM604", "Etiqueta de até 110 mm, de mesa", USB, [], "label"),
  no("knup-kp-im600", "Knup", "KP-IM600 e KP-IM602", "Etiqueta de até 110 mm, de mesa", USB, [], "label"),
  no("tomate-mdk-2054l", "Tomate", "MDK-2054L", "Etiqueta de até 108 mm, de mesa", USB, ["mdk-006"], "label"),
  no("brother-ql-800", "Brother", "QL-800, QL-810W e QL-820NWB", "Etiqueta em rolo próprio de até 62 mm, com corte", LANG, [], "label"),
  no("dymo-labelwriter-550", "Dymo", "LabelWriter 550", "Etiqueta em rolo próprio de até 61 mm", USB, ["lw550"], "label"),
  no("niimbot-b21", "Niimbot", "B1 e B21", "Etiqueta de 20 a 50 mm, portátil, com bateria", OWN, ["nimbot", "b18"], "label"),
  no("niimbot-d11", "Niimbot", "D11 e D110", "Etiqueta de até 15 mm, portátil, com bateria", OWN, ["nimbot"], "label"),
  no("nelko-p21", "Nelko", "P21", "Etiqueta de 14 mm, portátil, com bateria", "A etiqueta dela é estreita demais para um pedido.", ["nelco"], "label"),
  no("phomemo-m110", "Phomemo", "M110, M120 e M220", "Etiqueta de até 50 ou 75 mm, portátil", OWN, ["fomemo"], "label"),
  no("phomemo-pm-241-bt", "Phomemo", "PM-241-BT", "Etiqueta de envio de 100 × 150 mm, de mesa", DOUBT, ["fomemo", "d520", "pm241"], "label"),
  no("marklife-p12", "Marklife", "P12 e P15", "Etiqueta pequena, portátil, com bateria", OWN, ["mark life", "p50"], "label"),

  // Maquininhas e caixas com impressora dentro
  no("sunmi-v2", "Sunmi", "V2, V2s e V3", "Terminal de mão com impressora de 58 mm", "Ainda não confirmamos se o navegador enxerga a impressora interna.", ["v2 pro", "v2s plus", "pos"]),
  no("sunmi-t2", "Sunmi", "T2 e D3 Mini", "Caixa de mesa com tela e impressora", "Ainda não confirmamos se o navegador enxerga a impressora interna.", ["t2s", "pdv"]),
  no("elgin-m10", "Elgin", "Mini PDV M8 e M10", "Caixa de mesa com tela e impressora", "A impressora é interna e só imprime pelos aplicativos feitos para ela.", ["m10 pro", "pdv"]),
  no("gertec-gpos", "Gertec", "GPOS700 e GPOS720", "Terminal de cartão com impressora", INSIDE, ["tsg810", "maquininha"]),
  no("pagbank-moderninha", "PagBank", "Moderninha Smart e Pro", "Maquininha de cartão com impressora", INSIDE, ["pagseguro", "maquininha"]),
  no("mercadopago-point", "Mercado Pago", "Point Smart e Point Pro", "Maquininha de cartão com impressora", INSIDE, ["maquininha"]),
  no("stone-ton", "Stone", "Stone Smart e Ton T3", "Maquininha de cartão com impressora", INSIDE, ["maquininha", "ton"]),
  no("cielo-lio", "Cielo", "LIO", "Maquininha de cartão com impressora", INSIDE, ["maquininha", "cielo smart"]),
  no("getnet-get-smart", "Getnet", "Get Smart", "Maquininha de cartão com impressora", INSIDE, ["maquininha", "santander"]),
  no("infinitepay-smart", "InfinitePay", "Maquininha Smart", "Maquininha de cartão com impressora", INSIDE, ["infinite smart"]),
  no("sumup-solo-printer", "SumUp", "Solo Printer", "Maquininha de cartão com base que imprime", INSIDE, ["maquininha", "sum up"]),
  no("pax-a920", "PAX", "A920", "Terminal de cartão com impressora", INSIDE, ["maquininha"]),

  // Outras
  no("epson-ecotank", "Epson", "EcoTank", "Tinta, folha A4", SHEET, ["l3250", "l3210", "l3150", "tanque de tinta"]),
  no("hp-deskjet", "HP", "DeskJet e Smart Tank", "Tinta, folha A4", SHEET, ["2774", "2874"]),
  no("canon-mega-tank", "Canon", "Mega Tank", "Tinta, folha A4", SHEET, ["g3110", "g3160", "pixma"]),
  no("brother-laser", "Brother", "Laser HL e DCP", "Laser, folha A4", SHEET, ["hl-1202", "hl-1212w", "dcp-1602"]),
  no("epson-lx-350", "Epson", "LX-350", "Matricial, formulário contínuo", LANG, ["lx300", "impressora matricial"]),
  no("impressora-fiscal", "Bematech", "Impressora fiscal (ECF)", "Cupom fiscal antigo, de mesa", "Só imprime com programa fiscal.", ["mp-4000 fi", "ecf", "cupom fiscal"]),
  no("sat-fiscal", "Elgin", "SAT fiscal", "Caixinha que emite nota, não imprime", "Só conversa com programa de caixa.", ["linker", "sat"]),
];
