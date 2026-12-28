/** Categorias com figura 3D própria (fontes em scripts/arte/categorias) */
export const CATEGORY_FIGURES: ReadonlySet<string> = new Set([
  "restaurantes", "lanches", "pizzarias", "acai-e-doces", "padarias", "mercados", "farmacias", "moda", "calcados", "beleza",
  "saude", "pet", "casa-e-construcao", "eletronicos", "automotivo", "servicos", "agro", "presentes", "outros",
]);

/** O `?v=` muda junto com a arte, porque o celular guarda /icons */
export const categoryFigure = (slug: string) => (CATEGORY_FIGURES.has(slug) ? `/icons/categoria-${slug}.webp?v=1` : null);
