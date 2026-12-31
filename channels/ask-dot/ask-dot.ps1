# Talk to the owner's ChatGPT Dot through an Orca terminal running the Codex CLI.
# ASCII only: Windows PowerShell 5 misreads UTF-8 scripts without a BOM.
# Prints one JSON object: ok, id, handle, seconds, reply / error, logFailed.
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
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$bar = [string][char]0x2502
$id = 'D' + (Get-Date -Format 'HHmmss')
$start = Get-Date
$logFailed = $false
function Write-Log($event, $text) {
  if ($script:logFailed) { return }
  try {
    $row = [pscustomobject]@{ time=(Get-Date -Format 's'); id=$id; from=$From; event=$event; text=$text } | ConvertTo-Json -Compress
    [IO.Directory]::CreateDirectory($LogDir) | Out-Null
    [IO.File]::AppendAllText((Join-Path $LogDir ((Get-Date -Format 'yyyy-MM') + '.jsonl')), $row + "`n", (New-Object Text.UTF8Encoding($false)))
  } catch {
    # Never replace the outcome of an attempted send with a logging error.
    $script:logFailed = $true
  }
}
function Out-Result($ok, $reply, $err) {
  if ($ok) { Write-Log 'done' $reply } else { Write-Log 'failed' $err }
  [pscustomobject]@{ ok=$ok; id=$id; handle=$script:Handle; seconds=[int]((Get-Date)-$start).TotalSeconds; reply=$reply; error=$err; logFailed=$script:logFailed } | ConvertTo-Json -Compress
}
function Invoke-Terminal {
  # Native programs can fail without throwing. Never parse their errors as chat.
  $output = orca terminal @args 2>$null | Out-String -Width 400
  if ($LASTEXITCODE -ne 0) { throw 'terminal unavailable' }
  $output
}
function Read-Screen { Invoke-Terminal read --terminal $script:Handle }
function Send-Text([string]$text) { Invoke-Terminal send --terminal $script:Handle --text $text | Out-Null }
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
      # A separate message may start with the END marker itself. Keep its id.
      if ($dot) { $out += ''; $row = $row -replace "(dot $bar\s*)$id\b(?!-)\s*", '$1' }
    }
    if ($dot) { $out += ($row -replace "^\s*(\d\d:\d\d dot )?$bar ?", '') }
  }
  $m = [regex]::Match(($out -join "`n"), "(?s)^(.*?)$id-\s*END\b")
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
    Send-Text ([string][char]27 + '[5~')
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
  if ($up) { Send-Text ([string][char]27) }
  return $r
}
function Read-Draft {
  [string](Invoke-Terminal read --terminal $script:Handle --json | ConvertFrom-Json).result.terminal.draft
}
# A long question shows only its end in the input box, so look for the last words.
# Codex folds a paste of about 1000 characters or more into a label that gives its length.
function Test-Typed {
  $draft = Read-Draft
  if ($draft -match 'Pasted Content (\d+) chars') { return [Math]::Abs([int]$Matches[1] - $wrapped.Length) -le 5 }
  ($draft -replace '\s', '').Contains("joinedto${id}byahyphen")
}
# Validate the entire request before opening a terminal or touching a draft.
if ($PSBoundParameters.ContainsKey('FetchId')) {
  if ($FetchId -cnotmatch '\AD(?:[01][0-9]|2[0-3])[0-5][0-9][0-5][0-9]\z') {
    $id = $null
    Out-Result $false $null 'invalid fetch id; expected DHHmmss; nothing was sent'; exit 2
  }
  $id = $FetchId
} else {
  if ($PSBoundParameters.ContainsKey('MessageFile')) {
    if ($PSBoundParameters.ContainsKey('Message')) {
      Out-Result $false $null 'choose either -Message or -MessageFile; nothing was sent'; exit 2
    }
    try {
      $path = (Resolve-Path -LiteralPath $MessageFile).ProviderPath
      $Message = [IO.File]::ReadAllText($path, [Text.UTF8Encoding]::new($false, $true))
    } catch {
      Out-Result $false $null 'cannot read message file; nothing was sent'; exit 2
    }
  }
  if ([string]::IsNullOrWhiteSpace($Message)) { Out-Result $false $null 'no message'; exit 2 }
  $body = $Message -replace "`r`n?", "`n"
  $Extra = $Extra -replace "`r`n?", "`n"
  $wrapped = "[$id] $body`n($Extra Start your final reply with $id and finish it with the word END joined to $id by a hyphen. Keep it under 80 lines.)"
  if ($wrapped -match '[\x00-\x08\x0b-\x1f\x7f-\x9f]') {
    Out-Result $false $null 'message or extra contains control characters; nothing was sent'; exit 2
  }
  # PowerShell 5 needs explicit quote escaping. Count the escaped UTF-16 units,
  # including instructions, leaving room for the executable, flags and handle.
  if ($wrapped.Length -le 32000) { $typedText = $wrapped -replace '(\\*)"', '$1$1\"' }
  if ($wrapped.Length -gt 32000 -or $typedText.Length -gt 32000) {
    Out-Result $false $null 'message too long after escaping; shorten it; nothing was sent'; exit 2
  }
}
if (-not $Handle -and -not $Worktree) { Out-Result $false $null 'no worktree'; exit 2 }
$orcaCommand = Get-Command orca -ErrorAction SilentlyContinue
if (-not $orcaCommand) { Out-Result $false $null 'orca command not found; nothing was sent'; exit 4 }

# One conversation at a time: every caller shares the same Dot chat.
$mutex = New-Object Threading.Mutex($false, 'Global\botschool-ask-dot')
try { $got = $mutex.WaitOne(1000) } catch [Threading.AbandonedMutexException] { $got = $true }
if (-not $got) { Out-Result $false $null 'busy: another bot is talking to Dot'; exit 3 }
$enterAttempted = $false
try {
  if (-not $Handle) {
    try {
      $j = Invoke-Terminal create --worktree $Worktree --title 'Dot' --command "$Codex --no-daemon --enable tui_dots -c check_for_update_on_startup=false" --json | ConvertFrom-Json
      $Handle = $j.result.terminal.handle
    } catch { $Handle = $null }
    if (-not $Handle) { Out-Result $false $null 'terminal was not created'; exit 4 }
    if (-not (Wait-Screen 'for shortcuts' 60)) { Out-Result $false $null 'Codex did not become ready; a person should look at the terminal'; exit 4 }
    # Codex drops keys while it starts, so check that /dot was typed, and try again if Dot did not open.
    foreach ($try in 1..4) {
      Start-Sleep 2
      Send-Text ([string][char]0x15)
      Send-Text '/dot'
      if (-not (Wait-Screen '(?m)^(draft: "|\S? ?)/dot' 6)) { continue }
      Send-Text "`r"
      if (Wait-Screen 'Your Dot' 15) { break }
    }
  }
  # Never type a task unless Dot is on screen: otherwise it would go to Codex.
  if (-not (Wait-Screen 'Your Dot' 40)) { Out-Result $false $null 'not in the Dot conversation; nothing was sent'; exit 5 }

  if (-not $FetchId) {
  # A nonstandard executable path or handle might need more than the reserve.
  if ($typedText.Length + $orcaCommand.Path.Length + 2 * $Handle.Length + 64 -gt 32767) {
    Out-Result $false $null 'message too long after escaping; shorten it; nothing was sent'; exit 2
  }
  # The room title shows before the history, and loading the history clears the input box.
  # An empty chat has no history, so carry on after the wait.
  Wait-Screen "\d\d:\d\d (dot|you) $bar" 30 | Out-Null
  # Retyping is safe: nothing is sent before Enter.
  Write-Log 'sending' $Message
  if ($logFailed) { Out-Result $false $null 'cannot write the log; nothing was sent'; exit 10 }
  $typed = $false
  foreach ($try in 1..3) {
    Start-Sleep 4
    # Ctrl+C clears a draft of any length, but on an empty box it would leave the room.
    if (Read-Draft) {
      Send-Text ([string][char]3)
      Start-Sleep 2
      if (Read-Draft) { break }
    }
    if ((Read-Screen) -notmatch 'Your Dot') { break }
    Send-Text $typedText
    foreach ($look in 1..4) { Start-Sleep 2; if (Test-Typed) { break } }
    Start-Sleep 3
    if (Test-Typed) { $typed = $true; break }
  }
  if (-not $typed) { Out-Result $false $null 'the text did not reach the input box; nothing was sent'; exit 7 }
  $enterAttempted = $true
  Send-Text "`r"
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
    if ($FetchId -or $s -match "$id-\s*($bar\s*)?END\b") {
      $reply = Get-Reply
      if ($null -ne $reply) { break }
    }
  }
  if ($null -eq $reply) { Out-Result $false $null 'timed out; Dot may still be working, so read the chat before sending again'; exit 6 }
  Out-Result $true $reply $null; exit 0
} catch {
  if ($enterAttempted -or $FetchId) {
    Out-Result $false $null 'terminal unavailable; read the chat before sending again'; exit 9
  }
  Out-Result $false $null 'terminal unavailable; if closed, open a new one; nothing was sent'; exit 9
} finally {
  if ($Close -and $Handle) {
    # An already-closed terminal must not overwrite the result.
    try { Invoke-Terminal close --terminal $Handle | Out-Null } catch {}
  }
  $mutex.ReleaseMutex()
}
