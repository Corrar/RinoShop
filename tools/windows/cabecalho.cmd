/* 2>nul & cls
@echo off
rem ---------------------------------------------------------------------------
rem  Vitraa Impressora
rem
rem  Este arquivo instala no Windows o programa que recebe os pedidos do painel
rem  do Vitraa e manda para a impressora. Da para ler tudo o que ele faz aqui:
rem  a parte de cima monta o programa com uma ferramenta que ja vem no Windows,
rem  e a de baixo e o proprio programa. Nao pede administrador, nao baixa nada
rem  e so conversa com https://vitraa.com.br, dentro deste computador.
rem
rem  Para tirar: Configuracoes, Aplicativos instalados, Vitraa Impressora.
rem ---------------------------------------------------------------------------
setlocal
set "EU=%~f0"
rem daqui para a frente nada e procurado na pasta Downloads
cd /d "%SystemRoot%\System32"
title Vitraa Impressora
set "PASTA=%LOCALAPPDATA%\Vitraa Impressora"
set "CSC="
for %%A in (FrameworkArm64 Framework64 Framework) do if not defined CSC if exist "%SystemRoot%\Microsoft.NET\%%A\v4.0.30319\csc.exe" set "CSC=%SystemRoot%\Microsoft.NET\%%A\v4.0.30319\csc.exe"
echo.
echo   Vitraa Impressora
echo.
echo   Instalando. Leva alguns segundos...
if not defined CSC goto antigo
if not exist "%PASTA%" mkdir "%PASTA%"
"%CSC%" /nologo /codepage:65001 /target:winexe /optimize+ /out:"%PASTA%\instalador.exe" /r:System.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll "%EU%" > "%PASTA%\instalacao.txt" 2>&1
if errorlevel 1 goto falhou
start "" /wait "%PASTA%\instalador.exe" --instalar
if "%errorlevel%"=="2" goto admin
if not "%errorlevel%"=="0" goto falhou
del /f /q "%PASTA%\instalador.exe" "%PASTA%\instalacao.txt" >nul 2>&1
echo.
echo   Pronto. Volte para o Vitraa no navegador e toque em Continuar.
echo   Esta janela fecha sozinha.
"%SystemRoot%\System32\timeout.exe" /t 10 >nul 2>&1
exit /b 0

:admin
del /f /q "%PASTA%\instalador.exe" "%PASTA%\instalacao.txt" >nul 2>&1
echo.
echo   Este arquivo foi aberto como administrador, e nao precisa.
echo   Feche esta janela e abra de novo com dois cliques.
goto fim

:antigo
echo.
echo   Este Windows e antigo demais para o programa.
echo   Volte para o Vitraa e escolha "Fazer do jeito manual".
goto fim

:falhou
echo.
echo   O Windows nao deixou instalar.
echo   Volte para o Vitraa e escolha "Fazer do jeito manual".
if exist "%PASTA%\instalacao.txt" type "%PASTA%\instalacao.txt"

:fim
echo.
pause
exit /b 1
*/
