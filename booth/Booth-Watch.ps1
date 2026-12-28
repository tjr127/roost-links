# Watch-only bar TV page (Dec 27, 2026, Ty): what the bar TV shows, on an iPad or phone, at http://<the 3090>:8766/watch
# Nothing on it can be clicked, so nobody can move the 3090's mouse by accident. Its own file, like Booth-Guest.ps1; without it the
# booth runs as before. RoostCommentary-Panel.ps1 loads it and starts $WatchWorker in its own runspace: the booth's main loop never waits for it.
#  - OBS is only asked for a picture when an open page asks for one, and never more than about once a second however many are watching.
#    Nobody watching for 10 seconds: the connection to OBS is closed as well.
#  - It only ever reads from OBS (GetCurrentProgramScene, GetSourceScreenshot). It has no way to switch or change anything.
#  - It answers /watch (the page) and /watch/pic (the picture) on the panel's port. Which of the two listeners gets plain /watch depends on
#    Windows, so the panel's one can serve the page as well.
#  - Sound (RoostSound.cs, its own thread, /watch/sound/) starts with this worker but listens to nothing until a page turns its sound on.
# Windows PowerShell 5.1. ASCII only.

$WatchWorker = {
    $Wide = 1280; $Quality = 70      # size and JPEG quality of the picture
    $Fresh = 800                     # ms: a picture this new is handed out again instead of asking OBS for another
    $Idle = 10                       # seconds without anybody watching before OBS is let go
    $Retry = 5                       # seconds between tries while OBS can't be reached

    $script:Ws = $null; $script:N = 0; $script:TryAt = [datetime]::MinValue
    $script:Pic = $null; $script:PicAt = [datetime]::MinValue
    $script:CfgPath = $(if ($S.WatchObsCfg) { [string]$S.WatchObsCfg } else { Join-Path $env:APPDATA 'obs-studio\plugin_config\obs-websocket\config.json' })

    function Watch-Log([string]$t) { try { [IO.File]::AppendAllText([string]$S.LogFile, ("{0} [watch] {1}`r`n" -f (Get-Date -Format 'HH:mm:ss'), $t)) } catch {} }
    function Watch-Close { try { if ($script:Ws) { $script:Ws.Dispose() } } catch {}; $script:Ws = $null }
    function Watch-Send([string]$json) {
        $b = [Text.Encoding]::UTF8.GetBytes($json); $cts = New-Object Threading.CancellationTokenSource 1500
        try { $script:Ws.SendAsync((New-Object 'ArraySegment[byte]' -ArgumentList @(, $b)), [Net.WebSockets.WebSocketMessageType]::Text, $true, $cts.Token).Wait() } finally { $cts.Dispose() }
    }
    function Watch-Recv {
        $buf = New-Object byte[] 65536; $acc = New-Object IO.MemoryStream; $cts = New-Object Threading.CancellationTokenSource 2500
        try {
            do {
                $t = $script:Ws.ReceiveAsync((New-Object 'ArraySegment[byte]' -ArgumentList @(, $buf)), $cts.Token); $t.Wait(); $res = $t.Result
                if ($res.MessageType -eq [Net.WebSockets.WebSocketMessageType]::Close) { throw 'OBS closed the connection' }
                $acc.Write($buf, 0, $res.Count)
            } while (-not $res.EndOfMessage)
            return [Text.Encoding]::UTF8.GetString($acc.ToArray())
        } finally { $cts.Dispose(); $acc.Dispose() }
    }
    function Watch-Connect {
        Watch-Close
        $cfg = [IO.File]::ReadAllText($script:CfgPath) | ConvertFrom-Json
        if (-not $cfg.server_enabled) { throw "OBS's remote control is off" }
        $script:Ws = New-Object Net.WebSockets.ClientWebSocket; $cts = New-Object Threading.CancellationTokenSource 2000
        try { $script:Ws.ConnectAsync([Uri]('ws://127.0.0.1:{0}' -f [int]$cfg.server_port), $cts.Token).Wait() } finally { $cts.Dispose() }
        $hello = (Watch-Recv) | ConvertFrom-Json
        $d = @{ rpcVersion = 1; eventSubscriptions = 0 }
        if ($hello.d.authentication) {
            $sha = [Security.Cryptography.SHA256]::Create()
            $secret = [Convert]::ToBase64String($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes([string]$cfg.server_password + $hello.d.authentication.salt)))
            $d.authentication = [Convert]::ToBase64String($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($secret + $hello.d.authentication.challenge)))
        }
        Watch-Send (@{ op = 1; d = $d } | ConvertTo-Json -Depth 4 -Compress)
        if ([int]((Watch-Recv) | ConvertFrom-Json).op -ne 2) { throw 'OBS did not accept the password' }
    }
    # The answer as text; a picture is too long to be worth turning into an object
    function Watch-Req([string]$type, $data) {
        $script:N++; $rid = 'w' + $script:N
        $d = @{ requestType = $type; requestId = $rid }; if ($data) { $d.requestData = $data }
        Watch-Send (@{ op = 6; d = $d } | ConvertTo-Json -Depth 5 -Compress)
        for ($i = 0; $i -lt 5; $i++) { $t = Watch-Recv; if ($t.IndexOf('"' + $rid + '"') -ge 0) { return $t } }
        throw "no answer from OBS to $type"
    }
    # A new picture of whatever scene is on the bar TV now. $true if there is one to show.
    function Watch-Take {
        if ($script:Pic -and ((Get-Date) - $script:PicAt).TotalMilliseconds -lt $Fresh) { return $true }
        if (-not $script:Ws -and ((Get-Date) - $script:TryAt).TotalSeconds -lt $Retry) { return $false }
        $ok = $false
        try {
            if (-not $script:Ws) { $script:TryAt = Get-Date; Watch-Connect; Watch-Log 'somebody is watching: connected to OBS' }
            $ok = $true
            $sc = [string]((Watch-Req 'GetCurrentProgramScene') | ConvertFrom-Json).d.responseData.currentProgramSceneName
            $t = Watch-Req 'GetSourceScreenshot' @{ sourceName = $sc; imageFormat = 'jpg'; imageWidth = $Wide; imageCompressionQuality = $Quality }
            $i = $t.IndexOf('base64,'); if ($i -lt 0) { throw 'OBS sent no picture' }
            $i += 7; $j = $t.IndexOf('"', $i)
            $script:Pic = [Convert]::FromBase64String($t.Substring($i, $j - $i)); $script:PicAt = Get-Date
            $script:Said = ''
            return $true
        } catch {
            $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }
            if ($script:Said -ne $e.Message) { $script:Said = $e.Message; Watch-Log ('no picture: ' + $e.Message) }
            # lost in the middle: connect again on the next ask; couldn't connect at all: wait a little (TryAt was set just before)
            Watch-Close; if ($ok) { $script:TryAt = [datetime]::MinValue }; return $false
        }
    }

    try { $l = New-Object Net.HttpListener; $l.Prefixes.Add($(if ($S.PanelLan) { "http://+:$($S.PanelPort)/watch/" } else { "http://localhost:$($S.PanelPort)/watch/" })); $l.Start() } catch { $S.WatchErr = $_.Exception.Message; return }
    $snd = $false
    try {
        $cs = Join-Path (Split-Path ([string]$S.WatchPage)) 'RoostSound.cs'
        if (Test-Path $cs) {
            if (-not ('RoostSound' -as [type])) { Add-Type -TypeDefinition ([IO.File]::ReadAllText($cs)) }
            if ($S.WatchSoundFake) { [RoostSound]::Fake = $true }
            [RoostSound]::Start($(if ($S.PanelLan) { "http://+:$($S.PanelPort)/watch/sound/" } else { "http://localhost:$($S.PanelPort)/watch/sound/" }), [string]$S.LogFile); $snd = $true
        }
    } catch { Watch-Log ('no sound for the page: ' + $_.Exception.Message) }
    $S.WatchOk = $true; $seen = Get-Date; $script:Said = ''
    $wait = $l.BeginGetContext($null, $null)
    while (-not $S.Stop) {
        if (-not $wait.AsyncWaitHandle.WaitOne(250)) {
            if ($script:Ws -and ((Get-Date) - $seen).TotalSeconds -gt $Idle) { Watch-Close; $script:Pic = $null; $script:TryAt = [datetime]::MinValue; Watch-Log 'nobody is watching: let go of OBS' }
            continue
        }
        $ctx = $null; try { $ctx = $l.EndGetContext($wait) } catch {}
        $wait = $l.BeginGetContext($null, $null)
        if (-not $ctx) { continue }
        $done = $false
        try {
            $rs = $ctx.Response; $b = $null; $rs.Headers.Add('Cache-Control', 'no-store')
            # the same rule as the panel: only addresses on the home network
            if ([string]$ctx.Request.UserHostName -notmatch '^(localhost|127\.0\.0\.1|\[::1\]|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|[\w-]+(\.local)?)(:\d+)?$') { $rs.StatusCode = 403 }
            elseif ($ctx.Request.HttpMethod -eq 'GET' -and @('/watch', '/watch/') -contains $ctx.Request.Url.AbsolutePath) { $rs.ContentType = 'text/html; charset=utf-8'; $b = [IO.File]::ReadAllBytes([string]$S.WatchPage) }
            elseif ($ctx.Request.HttpMethod -ne 'GET' -or $ctx.Request.Url.AbsolutePath -ne '/watch/pic') { $rs.StatusCode = 404 }
            else {
                $seen = Get-Date
                if (Watch-Take) { $b = $script:Pic; $rs.ContentType = 'image/jpeg' } else { $rs.StatusCode = 503 }   # 503: the booth is fine, OBS isn't
            }
            if ($b) {
                # a phone that has just left the Wi-Fi may never take its picture: don't let it hold up the others
                $rs.ContentLength64 = $b.Length
                if (-not $rs.OutputStream.WriteAsync($b, 0, $b.Length).Wait(4000)) { $rs.Abort(); $done = $true }
            }
        } catch {} finally { if (-not $done) { try { $ctx.Response.Close() } catch {} } }
    }
    if ($snd) { try { [RoostSound]::Stop() } catch {} }
    Watch-Close; try { $l.Close() } catch {}
}
