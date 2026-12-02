# 忘记隐私工作区密码时，清空本机保存的验证记录。
#
# 隐私工作区的密码只保存在 <DSH_HOME>\plugin-data\privacy-vault.json 里（PBKDF2 验证串）。
# 删掉/清空这个文件就等于撤销全部上锁 —— 因为它是唯一的验证源。
# 脚本会先备份原文件，再写入空锁表；会话内容本身不受影响。

[CmdletBinding()]
param(
  # 只清除某个工作区的锁；省略则清除全部
  [string]$WorkspaceId,
  # 覆盖 DSH home（默认自动探测）
  [string]$DshHome,
  # 只演示，不改文件
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false) } catch {}

function Resolve-DshHome {
  param([string]$Explicit)
  if ($Explicit) {
    if (Test-Path -LiteralPath $Explicit) { return (Resolve-Path -LiteralPath $Explicit).Path }
    throw "指定的 DSH home 不存在：$Explicit"
  }
  $candidates = @()
  if ($env:DSH_HOME) { $candidates += $env:DSH_HOME }
  $candidates += (Join-Path $env:USERPROFILE '.dsh')
  foreach ($candidate in $candidates) {
    if ($candidate -and (Test-Path -LiteralPath (Join-Path $candidate 'plugin-data'))) { return (Resolve-Path -LiteralPath $candidate).Path }
  }
  foreach ($candidate in $candidates) {
    if ($candidate -and (Test-Path -LiteralPath (Join-Path $candidate 'sessions'))) { return (Resolve-Path -LiteralPath $candidate).Path }
  }
  throw '找不到 DSH home（可用 -DshHome 指定到你的 DSH home 目录，例如 -DshHome C:\Users\me\.dsh）'
}

$dshHome = Resolve-DshHome -Explicit $DshHome
$stateFile = Join-Path $dshHome 'plugin-data\privacy-vault.json'
Write-Host "DSH home : $dshHome"
Write-Host "验证文件 : $stateFile"

if (-not (Test-Path -LiteralPath $stateFile)) {
  Write-Host '这个 home 里没有任何隐私工作区的锁，无需处理。' -ForegroundColor Yellow
  return
}

$raw = Get-Content -LiteralPath $stateFile -Raw -Encoding UTF8
try { $state = $raw | ConvertFrom-Json } catch { $state = $null }
$locks = @()
if ($state -and $state.locks) { $locks = @($state.locks) }

Write-Host ("当前锁数量 : {0}" -f $locks.Count)
foreach ($lock in $locks) {
  $hint = if ($lock.hint) { $lock.hint } else { '（无提示）' }
  Write-Host ("  - {0}  提示：{1}" -f $lock.workspaceId, $hint)
}

$keep = @()
if ($WorkspaceId) {
  $keep = @($locks | Where-Object { $_.workspaceId -ne $WorkspaceId })
  if ($keep.Count -eq $locks.Count) {
    Write-Host "没有找到工作区 $WorkspaceId 的锁。" -ForegroundColor Yellow
    return
  }
}

if ($DryRun) {
  Write-Host '（DryRun）不会修改文件。' -ForegroundColor Cyan
  return
}

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = Join-Path (Split-Path -Parent $stateFile) ("privacy-vault.backup-$stamp.json")
Copy-Item -LiteralPath $stateFile -Destination $backup -Force
Write-Host "已备份到 : $backup"

$payload = [ordered]@{ version = 1; locks = @($keep) }
$json = $payload | ConvertTo-Json -Depth 8
[System.IO.File]::WriteAllText($stateFile, $json + "`n", [System.Text.UTF8Encoding]::new($false))

if ($WorkspaceId) {
  Write-Host "已解除工作区 $WorkspaceId 的密码保护，其余锁保留。" -ForegroundColor Green
} else {
  Write-Host ("已清空全部 {0} 个隐私锁。" -f $locks.Count) -ForegroundColor Green
}
Write-Host '回到 DSH 窗口等 30 秒（或按 Ctrl+R 刷新），锁屏就会消失；会话内容没有任何改动。'
