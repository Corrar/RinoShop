# Num Windows de verdade: abre o arquivo como a loja abre, imprime numa impressora de mentira e desinstala.
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$site = "https://vitraa.com.br"
$pasta = Join-Path $env:LOCALAPPDATA "Vitraa Impressora"
$exe = Join-Path $pasta "VitraaImpressora.exe"
$run = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
$tirar = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\VitraaImpressora"
function Confere($nome, $ok) { if ($ok) { Write-Host "ok   $nome" } else { throw "FALHOU: $nome" } }
function Estado { Invoke-RestMethod "http://127.0.0.1:28371/estado" -Headers @{ Origin = $site } }
function Instala($arquivo) {
  $p = Start-Process cmd.exe -ArgumentList "/d /c `"`"$arquivo`" < nul > `"$env:TEMP\tela.txt`" 2>&1`"" -PassThru -WindowStyle Hidden
  # não é -Wait: ele esperaria também o programa, que fica aberto
  $null = $p.Handle
  if (-not $p.WaitForExit(90000)) { Write-Host (Get-Content "$env:TEMP\tela.txt" -Raw); throw "a instalação não terminou" }
  Write-Host (Get-Content "$env:TEMP\tela.txt" -Raw)
  if (Test-Path "$pasta\instalacao.txt") { Write-Host (Get-Content "$pasta\instalacao.txt" -Raw) }
  Write-Host "saída: $($p.ExitCode)"
  $p.ExitCode
}

# pasta com o tipo de nome que quebra script: espaço, parênteses, acento e "&"
$baixados = Join-Path $env:TEMP "Loja & Cia (1) ação"
New-Item -ItemType Directory -Force $baixados | Out-Null
$arquivo = Join-Path $baixados "Vitraa-Impressora (2).cmd"
Copy-Item "public/programas/Vitraa-Impressora.cmd" $arquivo
Set-Content -Path $arquivo -Stream Zone.Identifier -Value "[ZoneTransfer]`r`nZoneId=3"

Confere "instala" ((Instala $arquivo) -eq 0)
Confere "a tela diz que está pronto" ((Get-Content "$env:TEMP\tela.txt" -Raw) -match "Pronto\. Volte para o Vitraa")
Confere "não sobra comando estranho na tela" (-not ((Get-Content "$env:TEMP\tela.txt" -Raw) -match "recogni|not found|error"))
Confere "o programa ficou aberto" (@(Get-Process VitraaImpressora).Count -eq 1)
Confere "abre com o Windows" ((Get-ItemProperty $run)."Vitraa Impressora" -eq "`"$exe`" --ligou")
Confere "aparece nos aplicativos instalados" ((Get-ItemProperty $tirar).DisplayName -eq "Vitraa Impressora")
Confere "e no menu Iniciar" (Test-Path "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Vitraa Impressora.lnk")
Confere "tem ícone" ((Get-Item "$pasta\vitraa.ico").Length -gt 500)
Confere "não pede administrador" ([Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes($exe)) -match "asInvoker")
Confere "só sobram os dois arquivos" (@(Get-ChildItem $pasta).Count -eq 2)
$id = (Get-Process VitraaImpressora).Id
$portas = @(Get-NetTCPConnection -State Listen -OwningProcess $id)
Confere "escuta só dentro do computador" ($portas.Count -eq 1 -and $portas[0].LocalAddress -eq "127.0.0.1" -and $portas[0].LocalPort -eq 28371)
$e = Estado
Confere "responde ao painel" ($e.app -eq "vitraa-impressora" -and $e.escolheu -eq $false -and $e.esperando -eq 0)
Write-Host ($e | ConvertTo-Json -Depth 5)

# impressora de rede que é, na verdade, um programa ouvindo na porta 9100
Add-PrinterPort -Name "VitraaTeste" -PrinterHostAddress "127.0.0.1" -PortNumber 9100
$criou = & $env:EXE --fila "Cozinha ação" "VitraaTeste"
$texto = Select-String -Path "$env:SystemRoot\inf\ntprint.inf" -Pattern "Generic / Text Only" -Quiet
if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64" -and -not $texto) {
  # o Windows ARM não traz o driver de texto: o programa tem de dizer que não deu, e o caminho direto pelo cabo continua
  Confere "sem o driver de texto, avisa ($criou)" ($criou -eq "preparo")
} else {
  Confere "cria a fila com o que já vem no Windows ($criou)" ($criou -eq "ok")
  Confere "com o driver de texto" ((Get-Printer "Cozinha ação").DriverName -eq "Generic / Text Only")
  $fila = @((Estado).impressoras | Where-Object { $_.nome -eq "Cozinha ação" })
  Confere "a fila aparece no painel" ($fila.Count -eq 1 -and $fila[0].ligada)
  Confere "impressora de PDF não aparece" (@((Estado).impressoras | Where-Object { $_.nome -match "PDF|XPS|OneNote|Fax" }).Count -eq 0)
  node --no-warnings tools/windows/teste/papel.mjs $fila[0].id
  Confere "o papel saiu byte a byte" ($LASTEXITCODE -eq 0)
  # ninguém ouvindo na 9100: a impressora está desligada, e o pedido fica na fila do Windows
  node --no-warnings tools/windows/teste/desligada.mjs $fila[0].id
  Confere "desligada: diz que ficou na fila" ($LASTEXITCODE -eq 0)
  Confere "e conta quantos esperam" ((Estado).esperando -eq 1)
  Get-PrintJob -PrinterName "Cozinha ação" | Remove-PrintJob
  for ($i = 0; $i -lt 20 -and (Estado).esperando -gt 0; $i++) { Start-Sleep 1 }
  Confere "saiu da fila: não conta mais" ((Estado).esperando -eq 0)
}

# cabo USB: o mesmo jeito de escrever, num cano do Windows
node --no-warnings tools/windows/teste/cabo.mjs
Confere "escreve direto no cabo, e sabe quando parou no meio" ($LASTEXITCODE -eq 0)

Invoke-RestMethod -Method Post "http://127.0.0.1:28371/abrir?ligado=1&caminho=/painel/pedidos&navegador=chrome" -Headers @{ Origin = $site } | Out-Null
Confere "guarda a escolha de abrir ao ligar" ((Estado).abrir -eq $true -and (Estado).escolheu -eq $true)

Confere "instala por cima com ele aberto" ((Instala $arquivo) -eq 0)
Confere "continua um só" (@(Get-Process VitraaImpressora).Count -eq 1 -and (Get-Process VitraaImpressora).Id -ne $id)
Confere "e lembra a escolha" ((Estado).abrir -eq $true)

$p = Start-Process $exe -ArgumentList "--desinstalar --quieto" -PassThru
$null = $p.Handle
if (-not $p.WaitForExit(60000)) { throw "não terminou de desinstalar" }
Confere "desinstala" ($p.ExitCode -eq 0)
for ($i = 0; $i -lt 20 -and (Test-Path $pasta); $i++) { Start-Sleep 1 }
Confere "não deixa arquivo" (-not (Test-Path $pasta))
Confere "nem no menu Iniciar" (-not (Test-Path "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Vitraa Impressora.lnk"))
Confere "nem programa aberto" (@(Get-Process VitraaImpressora -ErrorAction SilentlyContinue).Count -eq 0)
Confere "nem registro" (-not (Test-Path $tirar) -and -not (Test-Path "HKCU:\Software\Vitraa\Impressora") -and -not ((Get-ItemProperty $run).PSObject.Properties.Name -contains "Vitraa Impressora"))
