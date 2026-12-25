param([string]$Who='Jim',[string]$About='')   # Dec 25: -Who Janie -About Benny runs the interview with somebody who knows him
$ErrorActionPreference='Stop'; $src=[IO.File]::ReadAllText('/home/claude/booth/new.ps1')
function Block($name){ $i=$src.IndexOf("`n`$$name = {"); $i=$src.IndexOf('{',$i); $j=$src.IndexOf("`n}`n",$i); return $src.Substring($i+1,$j-$i-1) }
$m=[regex]::Match($src,"(?s)if \(-not \('RoostTalk' -as \[type\]\)\) \{\s*Add-Type -TypeDefinition @'\n(.*?)\n'@"); Add-Type -TypeDefinition $m.Groups[1].Value
[RoostTalk]::FakeDir='/tmp/e2e/wav'
$stub = [IO.File]::ReadAllText('/home/claude/roost-links/booth/Booth-Guest.ps1') + @'

$script:Spec = [IO.File]::ReadAllText('/tmp/e2e/spec.json') | ConvertFrom-Json
function Tts($who,$text){ return @{ wav=(New-Object byte[] 10); ms=[int](400+20*$text.Length) } }
function Claude($system,$user,$max,[bool]$big=$false){ Start-Sleep -Milliseconds 900; $n=($user -split 'WRITE NOW: ')[-1]; $k='follow'; if($n -match 'wants: ([^.]+)\.'){ $k=$Matches[1] } elseif($n -match 'thanks him'){ return '{"lines":[{"who":"scarlett","text":"Thank you, Dave. That is all I need."}]}' }; if($n -match 'promised to come back'){ $k='AGAIN '+$k }; if($n -match 'went blank'){ $k='SIMPLER '+$k }; return ('{"lines":[{"who":"scarlett","text":"'+$(if($n -match 'crude'){'CRUDE '}elseif($n -match 'for later'){'LATER '}elseif($n -match 'rather not'){'PASS '}else{'Noted, Jimmy. '})+'Tell me about '+$k+$(if($n -match 'ALL of these'){' ALL'})+', Jim?"}]}') }
function Talk-Words([byte[]]$wav,$terms,[bool]$early=$false){ Start-Sleep -Milliseconds 400; $n=[RoostTalk].GetField('FakeN','NonPublic,Static').GetValue($null); $t=($wav.Length-44)/32000.0; return ((@($script:Spec[$n-1]) | ?{ $_ -and $_[0] -le $t+0.4 } | %{ $_[1] }) -join ' ') }
'@
[IO.File]::WriteAllText('/tmp/e2e/guest-stub.ps1',$stub)
$S=[hashtable]::Synchronized(@{ GuestFile='/tmp/e2e/guest-stub.ps1'; GuestOk=$false; LogFile='/tmp/e2e/log.txt'; AgentKey='k'; Settings=@{ talkMic='lark'; playerInterviews=$true; talkUrl='http://127.0.0.1:8999'; sampleRate=22050; talkFast=$true; talkAcks=$true; guestQuiet=3.0; guestThink=8.0; guestBlank=10.0; guestMax=120; guestFollowUps=1; maxCallsPerNight=450; flirtTy=9; wornPhrases=@() }
 Jobs=(New-Object 'System.Collections.Concurrent.ConcurrentQueue[object]');Audio=(New-Object 'System.Collections.Concurrent.ConcurrentQueue[object]');Msgs=(New-Object 'System.Collections.Concurrent.ConcurrentQueue[object]');TalkAsk=(New-Object 'System.Collections.Concurrent.ConcurrentQueue[object]')
 History=[Collections.ArrayList]::Synchronized((New-Object Collections.ArrayList)); TalkId=0;TalkLive=$false;TalkPhase='';TalkQ=0;TalkQuestion='';TalkTurns=@();TalkState='';TalkNote='';TalkDoneQ=0;TalkWrap='';TalkCut='';TalkGolf=$false;TalkMoreN=0;TalkMoreDone=0;TalkSkipQ=0;TalkStep=0;Aliases=@{};BioText=@{};Titles=@{};Muted=$false;Level=5;Speaking=$false;Skip=$false;Stop=$false;NoAudio=$false;BioSeen=$null;BioNew=$false;Voices=@{};LastAudioEnd=(Get-Date) })
function Start-W($code){ $rs=[runspacefactory]::CreateRunspace();$rs.Open();$rs.SessionStateProxy.SetVariable('S',$S);$p=[powershell]::Create();$p.Runspace=$rs;[void]$p.AddScript($code);@{ps=$p;h=$p.BeginInvoke()} }
$aud='while(-not $S.Stop){$i=$null;if($S.Audio.TryDequeue([ref]$i)){$S.Speaking=$true;$S.Skip=$false;$e=(Get-Date).AddMilliseconds($i.ms);while((Get-Date) -lt $e -and -not $S.Skip){Start-Sleep -Milliseconds 30};$S.Speaking=$false;$S.LastAudioEnd=Get-Date;if($i.mark){$i.mark.done=$true}}else{Start-Sleep -Milliseconds 30}}'
$w=@((Start-W $aud),(Start-W (Block 'WriterWorker')),(Start-W (Block 'TalkWorker')))
function Sql($q){ Invoke-RestMethod -Method Post http://127.0.0.1:8999/x -Body (@{sql=$q}|ConvertTo-Json) }
Start-Sleep 6; "GuestOk $($S.GuestOk)"
. /home/claude/roost-links/booth/Booth-Guest.ps1; $Bios=@{Ty=1;KOB=1;Benny=1}; function Bio($n){ "Drinks lemonade" }; $LogFile=$S.LogFile; function Say($a,$b){}; function Bump-News{}
$st=Sql "interview_start('$Who','$About',10,'Ty','guest')"; "start ok=$($st.ok) err=$($st.error)"; $id=$st.iv.id
$x=$null; while(-not $S.TalkAsk.TryDequeue([ref]$x)){Start-Sleep -Milliseconds 100}; "kind guest: $($x.guest)"; Start-Guest $x
$did=@{more=1;skip=1;done=1}; $t0=Get-Date
while(((Get-Date)-$t0).TotalSeconds -lt 400){ Start-Sleep -Milliseconds 250; $v=(Sql "interview_state()").iv; if(@('waiting','live') -notcontains $v.state){break}
  if(-not $did.more -and $v.phase -eq 'talking' -and $v.question -match 'beat'){ [void](Sql "interview_tap($id,'more',$($v.q))"); $did.more=1 }
  elseif($did.more -and -not $did.skip -and $v.phase -eq 'listening' -and $v.question -match 'beat'){ [void](Sql "interview_tap($id,'skip',$($v.q))"); $did.skip=1 }
  elseif(-not $did.done -and $v.phase -eq 'listening' -and $v.question -match 'proud'){ Start-Sleep 5; [void](Sql "interview_tap($id,'done',$($v.q))"); $did.done=1 } }
"seconds $([int]((Get-Date)-$t0).TotalSeconds)  taps $($did.Keys -join ',')"; $f=Sql "interview_state()"; "state $($f.iv.state) note '$($f.iv.note)' step $($f.iv.step) q $($f.iv.q); bio owed: $($f.guest.player)"
$f.iv.turns | %{ "$($_.who): $($_.text)" }
[void](Sql "interview_bio($id,'saved')"); Start-Sleep 6; "BioNew after save: $($S.BioNew); live $($S.TalkLive); said $(@($S.TalkOver.said).Count)"
$w | %{ $_.ps.Streams.Error } | select -First 5; $S.Stop=$true
