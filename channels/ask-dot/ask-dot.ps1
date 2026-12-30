# Talk to the owner's ChatGPT Dot through an Orca terminal running the Codex CLI.
# ASCII only: Windows PowerShell 5 misreads UTF-8 scripts without a BOM.
# Prints one JSON object: ok, id, handle, seconds, reply / error.
param(
  [string]$Message = $env:DOT_MESSAGE,
  [string]$MessageFile,                    # UTF-8 text file; safer than quoting the message
  [string]$FetchId,                        # collect the reply to an earlier id; sends nothing
  [string]$Worktree = $env:DOT_WORKTREE,   # e.g. path:C:\some\folder already trusted by Codex
  [string]$Handle = $env:DOT_HANDLE,       # reuse the terminal from the previous turn
  [string]$Codex = $(if ($env:DOT_CODEX) { $env:DOT_CODEX } else { 'codex' }),
  [string]$From = $env:DOT_FROM,           # which bot is asking
  [string]$Extra = $env:DOT_EXTRA,         # the owner's standing instruction, added to every message
  [string]$LogDir = (Join-Path $HOME 'dot-log'),
  [int]$TimeoutSeconds = 300,
  [switch]$Close                           # close the terminal afterwards
)
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$bar = [string][char]0x2502
$id = 'D' + (Get-Date -Format 'HHmmss')
if ($FetchId) { $id = $FetchId; $Message = 'fetch' }
$start = Get-Date
function Write-Log($event, $text) {
  $row = [pscustomobject]@{ time=(Get-Date -Format 's'); id=$id; from=$From; event=$event; text=$text } | ConvertTo-Json -Compress
  [IO.Directory]::CreateDirectory($LogDir) | Out-Null
  [IO.File]::AppendAllText((Join-Path $LogDir ((Get-Date -Format 'yyyy-MM') + '.jsonl')), $row + "`n", (New-Object Text.UTF8Encoding($false)))
}
function Out-Result($ok, $reply, $err) {
  if ($ok) { Write-Log 'done' $reply } else { Write-Log 'failed' $err }
  [pscustomobject]@{ ok=$ok; id=$id; handle=$script:Handle; seconds=[int]((Get-Date)-$start).TotalSeconds; reply=$reply; error=$err } | ConvertTo-Json -Compress
}
function Read-Screen { orca terminal read --terminal $script:Handle 2>&1 | Out-String -Width 400 }
function Wait-Screen($pattern, $seconds) {
  $until = (Get-Date).AddSeconds($seconds)
  do { Start-Sleep 2; if ((Read-Screen) -match $pattern) { return $true } } while ((Get-Date) -lt $until)
  return $false
}
function Get-Rows($screen) {
  $screen -split "`r?`n" | Where-Object { $_ -match "^\s+(\d\d:\d\d (dot|you) )?$bar" -and $_ -notmatch "$bar\s+Read \d\d:\d\d\s*$" } | ForEach-Object { $_.TrimEnd() }
}
# The reply is everything Dot said after our question, up to the END mark: it may be several messages.
function Find-Reply($rows) {
  $asked = $false; $dot = $false; $out = @()
  foreach ($row in $rows) {
    if ($row -match "^\s+\d\d:\d\d (dot|you) $bar") {
      $dot = $asked -and $Matches[1] -eq 'dot'
      if ($row -match "you $bar\s*\[$id\]") { $asked = $true }
      if ($dot) { $out += ''; $row = $row -replace "(dot $bar\s*)$id\b\s*", '$1' }
    }
    if ($dot) { $out += ($row -replace "^\s*(\d\d:\d\d dot )?$bar ?", '') }
  }
  $m = [regex]::Match(($out -join "`n"), "(?s)^(.*?)$id-\s*END")
  if (-not $m.Success) { return $null }
  $r = $m.Groups[1].Value.Trim()
  # The screen wraps long links; put them back together.
  do { $before = $r; $r = $r -replace '(\(https?://[^\s)]+)\n\s*([^\s)]+)', '$1$2' } while ($r -ne $before)
  return $r
}
# Wait until the picture stops changing, so pages line up.
function Read-Settled {
  $rows = @(Get-Rows (Read-Screen))
  foreach ($n in 1..6) {
    Start-Sleep 1
    $next = @(Get-Rows (Read-Screen))
    $same = (($next -join "`n") -ceq ($rows -join "`n"))
    $rows = $next
    if ($same) { break }
  }
  $rows
}
# A reply taller than the screen is read by paging up and joining the pages on their shared lines.
function Get-Reply {
  $all = @(Read-Settled)
  $r = Find-Reply $all
  $up = 0
  while ($null -eq $r -and $up -lt 40) {
    orca terminal send --terminal $script:Handle --text ([string][char]27 + '[5~') | Out-Null
    Start-Sleep 2
    $up++
    $page = @(Read-Settled)
    if (($page -join "`n") -ceq ($all[0..($page.Count - 1)] -join "`n")) { break }
    # Three rows in common are enough to line up, even if a row near the edge was redrawn.
    if ($all.Count -ge 3) {
      for ($i = $page.Count - 3; $i -gt 0; $i--) {
        if (($page[$i..($i + 2)] -join "`n") -ceq ($all[0..2] -join "`n")) { $page = @($page[0..($i + 2)]); break }
      }
    }
    $k = [Math]::Min($page.Count, $all.Count)
    while ($k -gt 0 -and (($page[(-$k)..-1] -join "`n") -cne ($all[0..($k - 1)] -join "`n"))) { $k-- }
    $gap = @(); if ($k -eq 0) { $gap = @("  $bar [lines may be missing here]") }
    $all = @($page[0..($page.Count - $k - 1)]) + $gap + $all
    $r = Find-Reply $all
  }
  if ($up) { orca terminal send --terminal $script:Handle --text ([string][char]27) | Out-Null }
  return $r
}
function Read-Draft {
  try { [string](orca terminal read --terminal $script:Handle --json | Out-String | ConvertFrom-Json).result.terminal.draft } catch { '' }
}
# A long question shows only its end in the input box, so look for the last words.
# Codex folds a paste of about 1000 characters or more into a label that gives its length.
function Test-Typed {
  $draft = Read-Draft
  if ($draft -match 'Pasted Content (\d+) chars') { return [Math]::Abs([int]$Matches[1] - $wrapped.Length) -le 5 }
  ($draft -replace '\s', '').Contains("joinedto${id}byahyphen")
}
if ($MessageFile) { $Message = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $MessageFile).Path, [Text.Encoding]::UTF8).Trim() }
if (-not $Message) { Out-Result $false $null 'no message'; exit 2 }

# One conversation at a time: every caller shares the same Dot chat.
$mutex = New-Object Threading.Mutex($false, 'Global\botschool-ask-dot')
try { $got = $mutex.WaitOne(1000) } catch [Threading.AbandonedMutexException] { $got = $true }
if (-not $got) { Out-Result $false $null 'busy: another bot is talking to Dot'; exit 3 }
try {
  if (-not $Handle) {
    if (-not $Worktree) { Out-Result $false $null 'no worktree'; exit 2 }
    $j = orca terminal create --worktree $Worktree --title 'Dot' --command "$Codex --no-daemon --enable tui_dots -c check_for_update_on_startup=false" --json | Out-String | ConvertFrom-Json
    $Handle = $j.result.terminal.handle
    if (-not $Handle) { Out-Result $false $null 'terminal was not created'; exit 4 }
    if (-not (Wait-Screen 'for shortcuts' 60)) { Out-Result $false $null 'Codex did not become ready; a person should look at the terminal'; exit 4 }
    # Codex drops keys while it starts, so check that /dot was typed, and try again if Dot did not open.
    foreach ($try in 1..4) {
      Start-Sleep 2
      orca terminal send --terminal $Handle --text ([string][char]0x15) | Out-Null
      orca terminal send --terminal $Handle --text '/dot' | Out-Null
      if (-not (Wait-Screen '(?m)^(draft: "|\S? ?)/dot' 6)) { continue }
      orca terminal send --terminal $Handle --text "`r" | Out-Null
      if (Wait-Screen 'Your Dot' 15) { break }
    }
  }
  # Never type a task unless Dot is on screen: otherwise it would go to Codex.
  if (-not (Wait-Screen 'Your Dot' 40)) { Out-Result $false $null 'not in the Dot conversation; nothing was sent'; exit 5 }

  if (-not $FetchId) {
  $body = $Message -replace "`r`n?", "`n"
  $wrapped = "[$id] $body`n($Extra Start your final reply with $id and finish it with the word END joined to $id by a hyphen. Keep it under 80 lines.)"
  # The room title shows before the history, and loading the history clears the input box.
  # An empty chat has no history, so carry on after the wait.
  Wait-Screen "\d\d:\d\d (dot|you) $bar" 30 | Out-Null
  # Windows PowerShell 5 does not escape double quotes for programs, so do it here.
  $typedText = $wrapped -replace '(\\*)"', '$1$1\"'
  # Retyping is safe: nothing is sent before Enter.
  Write-Log 'sending' $Message
  $typed = $false
  foreach ($try in 1..3) {
    Start-Sleep 4
    # Ctrl+C clears a draft of any length, but on an empty box it would leave the room.
    if (Read-Draft) {
      orca terminal send --terminal $Handle --text ([string][char]3) | Out-Null
      Start-Sleep 2
      if (Read-Draft) { break }
    }
    if ((Read-Screen) -notmatch 'Your Dot') { break }
    orca terminal send --terminal $Handle --text $typedText | Out-Null
    foreach ($look in 1..4) { Start-Sleep 2; if (Test-Typed) { break } }
    Start-Sleep 3
    if (Test-Typed) { $typed = $true; break }
  }
  if (-not $typed) { Out-Result $false $null 'the text did not reach the input box; nothing was sent'; exit 7 }
  orca terminal send --terminal $Handle --text "`r" | Out-Null
  # A long question scrolls its own first line away, so look for its last words too.
  $shown = $false
  foreach ($try in 1..15) {
    Start-Sleep 2
    $rows = @(Get-Rows (Read-Screen)) -join "`n"
    if ($rows -match "you $bar\s*\[$id\]" -or ($rows -replace "[\s$bar]", '').Contains("joinedto${id}byahyphen")) { $shown = $true; break }
  }
  if (-not $shown) { Out-Result $false $null 'not confirmed as sent; read the chat before sending again'; exit 8 }
  Write-Log 'sent' $null
  }

  $until = (Get-Date).AddSeconds($TimeoutSeconds)
  $reply = $null
  while ((Get-Date) -lt $until) {
    Start-Sleep 4
    $s = Read-Screen
    if ($FetchId -or $s -match "$id-\s*($bar\s*)?END") {
      $reply = Get-Reply
      if ($null -ne $reply) { break }
    }
  }
  if ($null -eq $reply) { Out-Result $false $null 'timed out; Dot may still be working, so read the chat before sending again'; exit 6 }
  Out-Result $true $reply $null
} finally {
  if ($Close -and $Handle) { orca terminal close --terminal $Handle | Out-Null }
  $mutex.ReleaseMutex()
}
