// Emojis com ilustração 3D própria em /public/emoji (Fluent Emoji 3D, © Microsoft, licença MIT).
// Gerado a partir de src/lib/visuals.ts — ao adicionar um emoji novo lá, baixe o 3D correspondente.
const KEYS = new Set<string>(["1f319", "1f347", "1f34c", "1f34e", "1f354", "1f355", "1f357", "1f35a", "1f35d", "1f35f", "1f362", "1f366", "1f368", "1f36b", "1f36e", "1f371", "1f37a", "1f37c", "1f37d", "1f381", "1f382", "1f389", "1f393", "1f39f", "1f3a8", "1f3af", "1f3cb", "1f3d9", "1f3e0", "1f3ea", "1f3f7", "1f404", "1f408", "1f436", "1f43e", "1f440", "1f44b", "1f453", "1f455", "1f456", "1f457", "1f45a", "1f45f", "1f465", "1f485", "1f487", "1f487-200d-2640", "1f48a", "1f48e", "1f490", "1f4ac", "1f4b0", "1f4b3", "1f4b8", "1f4bb", "1f4bc", "1f4c5", "1f4c7", "1f4c8", "1f4c9", "1f4ca", "1f4cb", "1f4d3", "1f4da", "1f4e3", "1f4f1", "1f501", "1f50c", "1f50d", "1f50e", "1f525", "1f527", "1f528", "1f5c2", "1f680", "1f697", "1f69a", "1f69c", "1f6bf", "1f6c1", "1f6cb", "1f6cd", "1f6cf", "1f6d2", "1f6de", "1f6e0", "1f6e2", "1f6f5", "1f950", "1f956", "1f95f", "1f964", "1f969", "1f96a", "1f97e", "1f9b4", "1f9b7", "1f9c0", "1f9c3", "1f9ca", "1f9d4", "1f9e5", "1f9f1", "1f9f4", "1f9fa", "1f9fd", "1f9fe", "1fa73", "1fa74", "1fa79", "1fa7a", "1faa7", "1fad3", "23f3", "2615", "2699", "26fd", "2702", "2705", "2728", "2764", "2764-200d-1fa79", "2b50"]);

/** chave do arquivo (/emoji/<chave>.webp) do emoji, ou null se não houver ilustração 3D */
export function emojiAssetKey(char: string): string | null {
  const key = [...char]
    .map((c) => c.codePointAt(0)!)
    .filter((cp) => cp !== 0xfe0f)
    .map((cp) => cp.toString(16))
    .join("-");
  return KEYS.has(key) ? key : null;
}
