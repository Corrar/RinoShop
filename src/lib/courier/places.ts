/* As mesmas telas (combinado, contrato, vaga) moram em dois lugares: no site, para os links já mandados, e dentro do app do motoboy, que instalado não pode sair de /motoboy. Os avisos ao motoboy (notify.ts) abrem o app; os já enviados abrem o site */

const id = encodeURIComponent;

export const PLACES = {
  site: {
    deal: (x: string) => `/motoboys/combinado/${id(x)}`,
    contract: (x: string) => `/motoboys/combinado/${id(x)}/contrato`,
    job: (code: string) => `/m/${id(code)}`,
    deals: { href: "/motoboys/meu?aba=combinados", label: "Combinados" },
    jobs: { href: "/motoboys/meu", label: "Vagas" },
    profile: "/motoboys/meu?aba=perfil",
    signup: "/motoboys/cadastro",
    /** onde ele conta o seu lado de um caso */
    defend: "/motoboys/meu?aba=perfil",
    /** sem isto, as entregas ficam na tela da loja (/equipe) */
    orders: undefined,
  },
  app: {
    deal: (x: string) => `/motoboy/trabalhos/combinado/${id(x)}`,
    contract: (x: string) => `/motoboy/trabalhos/combinado/${id(x)}/contrato`,
    job: (code: string) => `/motoboy/trabalhos/vaga/${id(code)}`,
    // chega-se aqui também por Entregas e Ganhos, e o botão volta para lá pelo histórico
    deals: { href: "/motoboy/trabalhos", label: "Voltar" },
    jobs: { href: "/motoboy/trabalhos", label: "Voltar" },
    profile: "/motoboy/perfil",
    signup: "/motoboy/cadastro",
    defend: "/motoboy/perfil#relato",
    orders: "/motoboy/entregas",
  },
} as const;
/** Em que lugar a tela está. É texto para poder passar do servidor para o navegador */
export type Place = keyof typeof PLACES;
