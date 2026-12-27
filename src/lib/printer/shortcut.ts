/**
 * Atalho do Windows que abre o painel numa janela só dele, em que a impressão sai direto na impressora padrão.
 * - `--kiosk-printing` tira a janela de impressão do Chrome e do Edge;
 * - o perfil separado é o que faz a opção valer: com o navegador já aberto no perfil comum, ele ignoraria a opção.
 *   Por isso a loja entra na conta de novo na primeira vez;
 * - `--no-first-run` pula as boas-vindas desse perfil novo;
 * - passa pelo `start` porque ele acha o navegador onde estiver instalado e troca %LOCALAPPDATA% pela pasta da pessoa.
 */
export function windowsShortcut(origin: string, path: string, userAgent: string): string {
  const app = /\bEdg\//.test(userAgent) ? "msedge" : "chrome";
  return `cmd /c start "" ${app} --kiosk-printing --no-first-run --user-data-dir="%LOCALAPPDATA%\\Vitraa" --app=${origin}${path}`;
}
