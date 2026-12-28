// Sound for the watch-only bar TV page (Dec 27, 2026, Ty: "Could we add sound to the iPad page?"). Loaded by Booth-Watch.ps1.
// Listens to what the 3090 plays (Windows' main sound output, normally Voicemeeter Input: the announcers, the crowd, GSPro) and hands it to an open page
// in short pieces. Plays nothing, changes nothing, opens no microphone. Only runs while a page has its sound on: 5 seconds without one and it lets go.
//   GET /watch/sound/pcm?from=N   16-bit mono samples from number N on, as soon as there is about 0.2 s of them. X-From, X-Rate say which.
// One thread does everything, so the booth's own loops never wait for it. The recording part is the one from Check-Tone.ps1 (Dec 24).
// C# 5 (Windows PowerShell 5.1). ASCII only.
using System; using System.Collections.Generic; using System.Diagnostics; using System.IO; using System.Net; using System.Runtime.InteropServices; using System.Text.RegularExpressions; using System.Threading;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class RsEnumerator { }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface RsIEnum {
  [PreserveSig] int EnumAudioEndpoints(int f, int m, out IntPtr c); [PreserveSig] int GetDefaultAudioEndpoint(int f, int r, out RsIDev d); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface RsIDev {
  [PreserveSig] int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); [PreserveSig] int OpenPropertyStore(int a, out IntPtr s); [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id); }
[Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface RsIClient {
  [PreserveSig] int Initialize(int mode, int flags, long dur, long per, IntPtr fmt, IntPtr sess); [PreserveSig] int GetBufferSize(out uint n); [PreserveSig] int GetStreamLatency(out long l);
  [PreserveSig] int GetCurrentPadding(out uint n); [PreserveSig] int IsFormatSupported(int m, IntPtr f, out IntPtr c); [PreserveSig] int GetMixFormat(out IntPtr f);
  [PreserveSig] int GetDevicePeriod(out long d, out long m); [PreserveSig] int Start(); [PreserveSig] int Stop(); [PreserveSig] int Reset(); [PreserveSig] int SetEventHandle(IntPtr h);
  [PreserveSig] int GetService(ref Guid id, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface RsICap {
  [PreserveSig] int GetBuffer(out IntPtr d, out uint n, out uint fl, out ulong pos, out ulong qpc); [PreserveSig] int ReleaseBuffer(uint n); [PreserveSig] int GetNextPacketSize(out uint n); }

public static class RoostSound {
  public static bool Fake = false;            // cloud tests only: a steady tone instead of the PC's sound
  public static string Error = "";
  const int Ring = 1 << 18, Pad = 150, Piece = 200, Back = 300, Idle = 5000, Most = 12;   // samples kept (5 s); the rest in ms, and how many may wait at once
  static readonly short[] buf = new short[Ring];
  static long pos = 0; static int rate = 48000, chans = 2; static volatile bool on; static Thread th; static string log = "", said = "";
  static object en, dev; static RsIClient cl; static RsICap cap; static float[] tmp = new float[0]; static short[] got = new short[4800]; static int gotN = 0;
  static readonly Stopwatch sw = Stopwatch.StartNew(); static long t0 = 0, p0 = 0, firstPos = 0, fakeN = 0; static bool isOpen = false;   // the clock: sample p0 belongs to moment t0
  static long dataAt = 0, packets = 0, padded = 0, dropped = 0, quietest = 0; static bool filled = false;
  class Ask { public HttpListenerContext c; public long from, till; }

  public static void Start(string prefix, string logFile) {
    if (on) return; log = logFile; Error = ""; on = true;
    th = new Thread(delegate() { try { Run(prefix); } catch (Exception e) { Error = e.Message; Say("stopped: " + e.Message); } finally { Close(); on = false; } });
    th.IsBackground = true; /* a new thread is MTA, which the recording needs */ th.Start();
  }
  public static void Stop() { on = false; if (th != null) th.Join(1500); }
  static void Say(string t) { try { File.AppendAllText(log, DateTime.Now.ToString("HH:mm:ss") + " [watch] sound: " + t + "\r\n"); } catch { } }
  static void Ck(int hr, string w) { if (hr < 0) throw new Exception(w + " 0x" + hr.ToString("X8")); }

  static void Open() {
    if (!Fake) {
      en = new RsEnumerator(); RsIDev d; Ck(((RsIEnum)en).GetDefaultAudioEndpoint(0, 0, out d), "device"); dev = d;
      Guid g = new Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"); object o; Ck(d.Activate(ref g, 23, IntPtr.Zero, out o), "activate"); cl = (RsIClient)o;
      IntPtr f; Ck(cl.GetMixFormat(out f), "format");
      try {
        chans = Marshal.ReadInt16(f, 2); rate = Marshal.ReadInt32(f, 4); if (Marshal.ReadInt16(f, 14) != 32) throw new Exception("not float");
        Ck(cl.Initialize(0, 0x20000, 5000000, 0, f, IntPtr.Zero), "init");
      } finally { Marshal.FreeCoTaskMem(f); }
      Guid g2 = new Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"); Ck(cl.GetService(ref g2, out o), "service"); cap = (RsICap)o; Ck(cl.Start(), "start");
    }
    t0 = dataAt = sw.ElapsedMilliseconds; p0 = firstPos = pos; packets = padded = dropped = quietest = 0; filled = false; fakeN = 0; isOpen = true;
  }
  static void Close() {
    try { if (cl != null) cl.Stop(); } catch { }
    foreach (object o in new object[] { cap, cl, dev, en }) { try { if (o != null) Marshal.ReleaseComObject(o); } catch { } }
    cap = null; cl = null; dev = null; en = null; isOpen = false;
  }
  static void Put(short s) { buf[(int)(pos & (Ring - 1))] = s; pos++; }
  static void Drain() {
    long now = sw.ElapsedMilliseconds; gotN = 0;
    if (Fake) { long want = (now - t0) * rate / 1000; for (; fakeN < want; fakeN++) Put((short)(4500 * Math.Sin(2 * Math.PI * 440 * pos / rate))); return; }
    while (true) {
      uint n; Ck(cap.GetNextPacketSize(out n), "packet"); if (n == 0) break;
      IntPtr p; uint fr, fl; ulong a, b; Ck(cap.GetBuffer(out p, out fr, out fl, out a, out b), "buffer");
      int len = (int)fr * chans; if (tmp.Length < len) tmp = new float[len];
      bool quiet = (fl & 2) != 0; if (!quiet) Marshal.Copy(p, tmp, 0, len);
      Ck(cap.ReleaseBuffer(fr), "release");
      for (int i = 0; i < fr; i++) { float x = quiet ? 0 : (chans > 1 ? (tmp[i * chans] + tmp[i * chans + 1]) / 2 : tmp[i]); if (gotN == got.Length) Array.Resize(ref got, gotN * 2); got[gotN++] = (short)Math.Max(-32768, Math.Min(32767, x * 32767)); }
      packets++;
    }
    Feed(got, gotN, now);
  }
  // Puts what came in after what is there, by the clock. Windows sends nothing at all while nothing plays: that silence is filled in, so the page's sound keeps
  // running, and what then comes in late for a moment already filled is left out.
  // (On the 3090 Voicemeeter keeps sending, also when it is quiet: nothing was filled in or left out there, Dec 27.)
  static void Feed(short[] d, int n, long now) {
    long want = p0 + (now - t0) * rate / 1000;
    if (n == 0) { if (now - dataAt > Pad && want > pos) { padded += want - pos; filled = true; while (pos < want) Put(0); } return; }
    if (now - dataAt > quietest) quietest = now - dataAt;
    dataAt = now; int skip = 0; long ahead = pos + n - want;
    if (filled && ahead > rate / 50) { skip = (int)Math.Min(n, ahead); dropped += skip; }
    if (skip < n) filled = false;
    for (int i = skip; i < n; i++) Put(d[i]);
    if (skip == 0) p0 += (pos - want) / 64;   // follow the sound card's own clock, slowly
  }

  static readonly Regex home = new Regex(@"^(localhost|127\.0\.0\.1|\[::1\]|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|[\w-]+(\.local)?)(:\d+)?$");   // the panel's rule: home network only
  static void End(HttpListenerContext c, int code) { try { c.Response.StatusCode = code; c.Response.Close(); } catch { } }
  static void Send(Ask q) {
    int n = (int)(pos - q.from); byte[] b = new byte[n * 2];
    for (int i = 0; i < n; i++) { short s = buf[(int)((q.from + i) & (Ring - 1))]; b[2 * i] = (byte)(s & 255); b[2 * i + 1] = (byte)((s >> 8) & 255); }
    HttpListenerResponse r = q.c.Response;
    try {
      r.ContentType = "application/octet-stream"; r.Headers.Add("Cache-Control", "no-store"); r.Headers.Add("X-From", q.from.ToString()); r.Headers.Add("X-Rate", rate.ToString()); r.ContentLength64 = b.Length;
      r.OutputStream.BeginWrite(b, 0, b.Length, delegate(IAsyncResult a) { try { r.OutputStream.EndWrite(a); r.Close(); } catch { try { r.Abort(); } catch { } } }, null);   // a phone that left the Wi-Fi holds nobody up
    } catch { try { r.Abort(); } catch { } }
  }

  static void Run(string prefix) {
    HttpListener l = new HttpListener(); l.Prefixes.Add(prefix); l.Start();
    List<Ask> wait = new List<Ask>(); long asked = -Idle, tryAt = 0; IAsyncResult next = l.BeginGetContext(null, null);
    try {
      while (on) {
        bool got = next.AsyncWaitHandle.WaitOne(isOpen ? 10 : 250); long now = sw.ElapsedMilliseconds;
        if (got) {
          HttpListenerContext c = null; try { c = l.EndGetContext(next); } catch { } next = l.BeginGetContext(null, null);
          if (c != null) {
            long from;
            if (!home.IsMatch(c.Request.UserHostName ?? "")) End(c, 403);
            else if (c.Request.HttpMethod != "GET" || c.Request.Url.AbsolutePath != "/watch/sound/pcm") End(c, 404);
            else if (wait.Count >= Most) End(c, 503);
            else { asked = now; if (!long.TryParse(c.Request.QueryString["from"], out from)) from = -1; wait.Add(new Ask { c = c, from = from, till = now + 3000 }); }
          }
        }
        if (!isOpen && wait.Count > 0 && now >= tryAt) {
          try { Open(); said = ""; Say("a page has its sound on, " + rate + " Hz"); } catch (Exception e) { Close(); tryAt = now + 2000; if (said != e.Message) { said = e.Message; Say("can't listen: " + e.Message); } }
        }
        if (isOpen) {
          if (now - asked > Idle) { Close(); Say(string.Format("nobody is listening: let go ({0} packets, filled in {1} ms, left out {2} ms, longest wait {3} ms)", packets, padded * 1000 / rate, dropped * 1000 / rate, quietest)); }
          // the main output was changed or unplugged: open the new one on the next turn
          else try { Drain(); } catch (Exception e) { Say("lost: " + e.Message); Close(); tryAt = now + 500; }
        }
        for (int i = wait.Count - 1; i >= 0; i--) {
          Ask q = wait[i]; if (!isOpen) { if (now < tryAt) { End(q.c, 503); wait.RemoveAt(i); } continue; }
          if (q.from < firstPos || q.from > pos || pos - q.from > Ring / 2) q.from = Math.Max(firstPos, pos - (long)rate * Back / 1000);
          if (pos - q.from >= (long)rate * Piece / 1000) { Send(q); wait.RemoveAt(i); } else if (now > q.till) { End(q.c, 503); wait.RemoveAt(i); }
        }
      }
    } finally { foreach (Ask q in wait) End(q.c, 503); try { l.Close(); } catch { } }
  }
}
