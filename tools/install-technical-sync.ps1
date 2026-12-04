$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node.exe).Source
$script = Join-Path $project 'tools\sync-technical-data.js'
$taskName = 'Formis Certifica - Sincronizar dados tecnicos'
if (-not $env:FORMIS_SYNC_EMAIL -or -not $env:FORMIS_SYNC_PASSWORD) {
  throw 'Defina FORMIS_SYNC_EMAIL e FORMIS_SYNC_PASSWORD antes de instalar a tarefa.'
}
$action = New-ScheduledTaskAction -Execute $node -Argument ('"{0}"' -f $script) -WorkingDirectory $project
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5) -RepetitionDuration (New-TimeSpan -Days 3650)
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -User $env:USERNAME -RunLevel Limited -Force | Out-Null
Write-Host "Tarefa instalada: $taskName"
Write-Host 'Ela executara a cada 5 minutos usando as variaveis de ambiente do usuario.'
