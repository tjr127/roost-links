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
$r.Queue.Clear(); Is 'then goodbye' (Guest-Plan $r '').mode 'bye'
if ((Get-Content "$PSScriptRoot/Booth-Guest.ps1" -Raw) -match '[^\x00-\x7F]') { $script:bad++; 'FAIL not ASCII' }
"$($script:n) checks, $($script:bad) failed"; if ($script:bad) { exit 1 }
