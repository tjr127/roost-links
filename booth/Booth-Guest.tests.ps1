. "$PSScriptRoot/Booth-Guest.ps1"
$script:bad = 0; $script:n = 0
function Is($name, $got, $want) { $script:n++; if ("$got" -ne "$want") { $script:bad++; "FAIL $name : got '$got' want '$want'" } }
foreach ($t in 'So we were on the 14th and','He was, um...','It was my','We went to','I grew up in','Let me think.','Well, uh.','and then,') { Is "unfinished: $t" (Guest-Unfinished $t) $true }
foreach ($t in 'Two kids.','Yes.','That''s what it is.','I work for the county','Nobody','That''s all I''m good for.','Bud Light',"Kevin O'Brien") { Is "finished: $t" (Guest-Unfinished $t) $false }
# Plays a man talking: segments of (talk seconds, quiet seconds, text after it). Returns what happened and when.
function Play($segs, $opt = @{}) {
  $L = @{ SinceAsk=0; Spoke=$false; Quiet=0; AnswerSec=0; Text=$null; Nudged=$false; Reworded=[bool]$opt.Reworded; Second=[bool]$opt.Second; DoneTap=$false; SkipTap=$false }
  $log = @(); $t = 0.0; $dt = 0.1
  foreach ($s in $segs) {
    for ($i = 0; $i -lt [math]::Round($s[0] / $dt); $i++) { $t += $dt; $L.SinceAsk = $t; $L.Spoke = $true; $L.Quiet = 0; $L.Text = $null; $L.AnswerSec += $dt
      $a = Guest-Next $L; if ($a -ne 'listen') { return (($log + ("{0}@{1:0.0}" -f $a, $t)) -join ' ') } }
    for ($i = 0; $i -lt [math]::Round($s[1] / $dt); $i++) { $t += $dt; $L.SinceAsk = $t; if ($L.Spoke) { $L.Quiet += $dt; $L.AnswerSec += $dt; if ($L.Quiet -ge 1) { $L.Text = $s[2] } }
      $a = Guest-Next $L
      if ($a -eq 'nudge') { $log += ("nudge@{0:0.0}" -f $t); $L.Nudged = $true; $L.Quiet = 0; continue }
      if ($a -eq 'reword') { $log += ("reword@{0:0.0}" -f $t); $L.Reworded = $true; $t = 0; $L.SinceAsk = 0; continue }
      if ($a -ne 'listen') { return (($log + ("{0}@{1:0.0}" -f $a, $t)) -join ' ') } }
  }
  return (($log + 'listen') -join ' ')
}
function Near($name, $got, $pattern) { $script:n++; if ($got -notmatch "^$pattern$") { $script:bad++; "FAIL $name : $got" } }
Near 'finished answer: 3 s' (Play @(,@(5,20,'I sell insurance.'))) 'next@(8\.0|8\.1)'
Near 'thinks 2.5 s mid-story, goes on' (Play @(@(5,2.5,'We were on 14.'),@(4,20,'We were on 14. I hit it in the pond.'))) 'next@14\.[56]'
Near 'thinks 6 s mid-sentence, goes on' (Play @(@(5,6,'We were on 14 and'),@(4,20,'We were on 14 and I hit it in the pond.'))) 'next@18\.[01]'
Near 'stuck mid-sentence: nudge, then on' (Play @(,@(5,30,'It was, um'))) 'nudge@13\.[01] next@21\.[0-2]'
Near 'nudged, then finishes' (Play @(@(5,10,'It was, um'),@(3,20,'It was, um, Dave.'))) 'nudge@13\.[01] next@21\.[01]'
Near 'blank: reword then later' (Play @(,@(0,40,$null))) 'reword@10\.[01] later@10\.[01]'
Near 'blank second time round: drop it' (Play @(,@(0,40,$null)) @{Second=$true}) 'reword@10\.[01] skip@10\.[01]'
Near 'never stops: 2 minutes' (Play @(,@(200,1,'x'))) 'next@120\.[01]'
Near 'speech to text down' (Play @(,@(5,20,$null))) 'next@10\.[01]'
Is 'done tap' (Guest-Next @{Spoke=$true;AnswerSec=2;Quiet=0;DoneTap=$true}) 'next'
Is 'skip tap wins' (Guest-Next @{Spoke=$true;AnswerSec=2;Quiet=0;DoneTap=$true;SkipTap=$true}) 'skip'
Is 'done tap, nothing said' (Guest-Next @{Spoke=$false;SinceAsk=2;DoneTap=$true}) 'skip'
$r = New-GuestRun; $seen = @()
while ($t = Guest-Advance $r) { $seen += $t.key; if (@('worst','brags') -contains $t.key) { Guest-Later $r } }
Is 'order' ($seen -join ',') 'name,life,crew,game,worst,rivals,brags,vices,likes,worst,brags,off'
Is 'topic count' $r.Step 10
Is 'asked count' $r.Asked 12
$r = New-GuestRun; $f = 0; $long = 'one two three four five six seven eight nine ten eleven twelve thirteen'
while ($t = Guest-Advance $r) { if (Guest-MayFollow $r 'Short one.') { $f += 100 }; if (Guest-MayFollow $r $long) { Guest-Follow $r; $f++ }; if (Guest-MayFollow $r $long) { $f += 100 } }
Is 'follow-ups capped' $f 4
Is 'asked with follow-ups' $r.Asked 14
$r = New-GuestRun; [void](Guest-Advance $r); $p = Guest-Plan $r $long; Is 'no follow-up on the name' "$($p.mode) $($p.topic.key) $($r.Asked)" 'next life 1'
Guest-Commit $r $p; $p = Guest-Plan $r $long; Is 'plan a follow-up' "$($p.mode) $($p.topic.key)" 'follow life'; Guest-Commit $r $p; Is 'then move on' (Guest-Plan $r $long).topic.key 'crew'
foreach ($t in 'Boy, can we come back to that one at the end? Let me think about it','Skip that one.','Ask me later.','Let me think about that','Can you get back to me on that? Go back to it later, save that for the end') { Is "later: $t" (Guest-WantsLater $t) $true }
foreach ($t in 'I went back to that course twice','I come back to Hershey every year.','He never let me forget it','We skipped school') { Is "not later: $t" (Guest-WantsLater $t) $false }
Is 'thinking out loud waits' (Guest-Unfinished 'Boy. Let me think about that.') $true
Is 'Jim, word for word' (Guest-Unfinished 'Boy, can we come back to that one at the end? Let me think about it') $false
Is 'asked to come back does not wait' (Guest-Unfinished 'Can we come back to that one at the end?') $false
$q = New-GuestRun; $seen = @(); while ($t = Guest-Advance $q) { do { $seen += $t.key; $p = Guest-Plan $q $(if (@('brags','likes') -contains $t.key) { 'Can we come back to that one?' } else { 'Short.' }); if ($p.mode -eq 'bye') { break }; Guest-Commit $q $p; $t = $q.Topic } while ($true); break }
Is 'come back works' ($seen -join ',') 'name,life,crew,game,worst,rivals,brags,vices,likes,brags,likes,off'
$q = New-GuestRun; while ($q.Topic.key -ne 'likes') { [void](Guest-Advance $q) }; $p = Guest-Plan $q 'Can we come back to that?'; Is 'nothing in between: move on' "$($p.topic.key) $($p.later)" 'off False'
Is 'crude' (Guest-Crude 'I was having oral sex with this girl') $true; Is 'not crude' (Guest-Crude 'Cocktails, a dickens of a slice, Essex, and the Middlesex club') $false
$q = New-GuestRun; [void](Guest-Advance $q); [void](Guest-Advance $q); Is 'no follow-up on crude' (Guest-MayFollow $q ('one two three four five six seven eight nine ten eleven sex twelve')) $false
$t9 = @(1..8 | ForEach-Object { Guest-Tmi }); Is 'eight different remarks' @($t9 | Select-Object -Unique).Count 8; Is 'then it starts over' ([bool](Guest-Tmi)) $true
Is 'her remarks pass her own filter' @($GuestTmis | Where-Object { Guest-Crude $_ }).Count 0
$q = New-GuestRun; while ($q.Topic.key -ne 'game') { [void](Guest-Advance $q) }; Guest-Follow $q; $p = Guest-Plan $q 'I have not played yet. Can we come back to that one later?'; Guest-Commit $q $p
Is 'follow-up passed on: topic is not repeated' "$($p.pass) $($p.later) $($q.Topic.key) $($q.Later.Count)" 'True False worst 0'
foreach ($t in 'Tell me about the day job.','What do you drink?','Right. Walk me through it.') { Is "asks: $t" (Guest-Asks $t) $true }
Is 'does not ask' (Guest-Asks 'Skinny Pete, a menace on the greens.') $false
Is 'no promises' (Guest-NoPromise "Thanks, Skinny Pete, that's everything I need for the booth. Your crush stays off the air, I promise, and so does the drink list.") "Thanks, Skinny Pete, that's everything I need for the booth."
Is 'plain goodbye kept' (Guest-NoPromise 'That is all I need. Thank you, Jared.') 'That is all I need. Thank you, Jared.'
Is 'name out' (Guest-NoName 'A dean, Jimmy, so you keep them in line. Jim, what do you drink, jimmy?' 'jim') 'A dean, so you keep them in line. What do you drink?'
Is 'name kept inside words' (Guest-NoName 'Is it a Jimson weed, or do you know Jim Beam?' 'jim') 'Is it a Jimson weed, or do you know Jim Beam?'
Is 'name rule' ((Guest-Order @{mode='next';topic=(Guest-Topic 'game')} $false 4) -match 'does not use his name') $false
Is 'all of it' ((Guest-Order @{mode='next';topic=(Guest-Topic 'life')} $false 1) -match 'ALL of these') $true
$r.Queue.Clear(); Is 'then goodbye' (Guest-Plan $r '').mode 'bye'
# Dec 25: somebody who knows a player
$script:GuestAbout = 'Benny'; $r = New-GuestRun; $seen = @(); $txt = ''
while ($t = Guest-Advance $r) { $seen += $t.key; $txt += "$($t.about) $($t.ask) $($t.again) " }
Is 'about: order' ($seen -join ',') 'tie,real,story,side,golf,habits,brags,needle,good,off'
Is 'about: no hole left for the name' ($txt -match '\{') $false
Is 'about: every question ends in a question or asks' (@(Guest-List | Where-Object { -not (Guest-Asks $_.ask) -or -not (Guest-Asks $_.again) }).Count) 0
Is 'about: his name is in the order' ((Guest-Order @{mode='next';topic=(Guest-Topic 'habits')} $false 1) -match 'habits of Benny') $true
$r = New-GuestRun; [void](Guest-Advance $r); Is 'about: may follow up on how they met' (Guest-MayFollow $r $long) $true
$Bios = @{ Ty = 1; Benny = 1; KOB = 1 }; $LogFile = [IO.Path]::GetTempFileName(); $S = @{ Jobs = (New-Object Collections.Queue) }
function Bump-News {}; function Say($a, $b) {}; function Bio($n) { "Bio of $n | Drinks: lemonade" }
Start-Guest @{ player = 'Janie'; topic = 'Benny'; questions = 10 }; $j = $S.Jobs.Dequeue()
Is 'about: job' "$($j.guest) $($j.player) $($j.about)" 'True Janie Benny'
Is 'about: she has his bio' ($j.prompt -match 'WHAT THE BOOTH HAS ON Benny: Bio of Benny') $true
Is 'about: neither of them is in the others' ($j.prompt -match 'The others: KOB\.') $true
Start-Guest @{ player = 'Jim'; topic = ''; questions = 10 }; $j = $S.Jobs.Dequeue(); Is 'new guest as before' "$($j.about)|$($j.prompt -match 'A NEW GUEST, Jim\.')" '|True'
$script:GuestAbout = ''; Is 'new guest: topics as before' (New-GuestRun).Queue[0] 'name'
if ((Get-Content "$PSScriptRoot/Booth-Guest.ps1" -Raw) -match '[^\x00-\x7F]') { $script:bad++; 'FAIL not ASCII' }
"$($script:n) checks, $($script:bad) failed"; if ($script:bad) { exit 1 }
