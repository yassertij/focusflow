// ff-media: reads the "now playing" session that Windows exposes to its media
// flyout (Global System Media Transport Controls) and forwards play/pause/skip.
// Works with the Spotify desktop app on Free and Premium, no Web API needed.
//
// Protocol (one line per request on stdin, one JSON line per reply on stdout):
//   now       -> {"ok":true,"app":"Spotify.exe","title":..,"artist":..,"album":..,
//                 "status":"Playing","positionMs":..,"durationMs":..,"key":..,"thumb":"<base64 or null>"}
//                 ("thumb" is only sent when the track changes; otherwise omitted)
//   playpause | next | previous -> {"ok":true}
//   vol            -> {"ok":true,"volume":0-100,"muted":bool,"device":".."}   (Windows Core Audio)
//   setvol <0-100> -> same reply, after setting the default output device's master volume
//   mute <0|1>     -> same reply, after (un)muting
//   quit      -> exits
// Build: scripts/build-native.cjs (uses the .NET Framework csc.exe shipped with Windows).

using System;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Windows.Foundation;
using Windows.Media.Control;
using Windows.Storage.Streams;

public static class FfMedia
{
    static GlobalSystemMediaTransportControlsSessionManager manager;
    static string lastKey = null;

    /// Blocks on a WinRT async operation without System.Runtime.WindowsRuntime (AsTask).
    static T Wait<T>(IAsyncOperation<T> op)
    {
        var until = DateTime.UtcNow.AddSeconds(10);
        while (op.Status == AsyncStatus.Started)
        {
            if (DateTime.UtcNow > until) { op.Cancel(); throw new TimeoutException("Media session did not respond"); }
            Thread.Sleep(5);
        }
        if (op.Status != AsyncStatus.Completed) throw op.ErrorCode ?? new InvalidOperationException("Operation " + op.Status);
        return op.GetResults();
    }

    static GlobalSystemMediaTransportControlsSession Pick()
    {
        if (manager == null) manager = Wait(GlobalSystemMediaTransportControlsSessionManager.RequestAsync());
        var sessions = manager.GetSessions();
        var spotify = sessions.FirstOrDefault(s => s.SourceAppUserModelId.IndexOf("spotify", StringComparison.OrdinalIgnoreCase) >= 0);
        return spotify ?? manager.GetCurrentSession();
    }

    static string Esc(string s)
    {
        if (s == null) return "null";
        var sb = new StringBuilder("\"");
        foreach (var c in s)
        {
            if (c == '"') sb.Append("\\\"");
            else if (c == '\\') sb.Append("\\\\");
            else if (c < 0x20) sb.AppendFormat("\\u{0:x4}", (int)c);
            else sb.Append(c);
        }
        return sb.Append('"').ToString();
    }

    static string Now()
    {
        var s = Pick();
        if (s == null) { lastKey = null; return "{\"ok\":true,\"app\":null}"; }
        var p = Wait(s.TryGetMediaPropertiesAsync());
        var info = s.GetPlaybackInfo();
        var tl = s.GetTimelineProperties();
        var key = s.SourceAppUserModelId + "|" + p.Title + "|" + p.Artist + "|" + p.AlbumTitle;
        string thumb = null;
        string thumbError = null;
        if (key != lastKey)
        {
            if (p.Thumbnail != null)
            {
                try
                {
                    var st = Wait(p.Thumbnail.OpenReadAsync());
                    var size = (uint)st.Size;
                    using (var reader = new DataReader(st.GetInputStreamAt(0)))
                    {
                        var n = Wait(reader.LoadAsync(size));
                        var bytes = new byte[n];
                        reader.ReadBytes(bytes);
                        thumb = Convert.ToBase64String(bytes);
                    }
                    st.Dispose();
                }
                catch (Exception e) { thumb = ""; thumbError = e.GetBaseException().Message; }
            }
            else { thumb = ""; thumbError = "no thumbnail yet"; }
            // Only remember the track once its cover was read, so a cover that
            // Spotify publishes late is picked up on the next poll.
            if (thumb.Length > 0) lastKey = key;
        }
        // Spotify updates the timeline only on state changes; extrapolate while playing.
        double pos = tl.Position.TotalMilliseconds;
        if (info.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing && tl.LastUpdatedTime.Year > 2000)
            pos += (DateTimeOffset.Now - tl.LastUpdatedTime).TotalMilliseconds;
        double dur = (tl.EndTime - tl.StartTime).TotalMilliseconds;
        if (dur > 0 && pos > dur) pos = dur;
        return "{\"ok\":true,\"app\":" + Esc(s.SourceAppUserModelId) +
               ",\"title\":" + Esc(p.Title) + ",\"artist\":" + Esc(p.Artist) + ",\"album\":" + Esc(p.AlbumTitle) +
               ",\"status\":" + Esc(info.PlaybackStatus.ToString()) +
               ",\"positionMs\":" + ((long)Math.Max(0, pos)).ToString() + ",\"durationMs\":" + ((long)Math.Max(0, dur)).ToString() +
               ",\"key\":" + Esc(key) +
               (thumb != null ? ",\"thumb\":" + (thumb.Length == 0 ? "null" : Esc(thumb)) : "") +
               (thumbError != null ? ",\"thumbError\":" + Esc(thumbError) : "") + "}";
    }

    static string Control(string cmd)
    {
        var s = Pick();
        if (s == null) return "{\"ok\":false,\"error\":\"No media session\"}";
        bool ok = false;
        if (cmd == "playpause") ok = Wait(s.TryTogglePlayPauseAsync());
        else if (cmd == "next") ok = Wait(s.TrySkipNextAsync());
        else if (cmd == "previous") ok = Wait(s.TrySkipPreviousAsync());
        return ok ? "{\"ok\":true}" : "{\"ok\":false,\"error\":\"The player refused the command\"}";
    }

    static string Volume(string cmd)
    {
        var ep = CoreAudio.Endpoint();
        try
        {
            if (cmd.StartsWith("setvol "))
            {
                int v;
                if (!int.TryParse(cmd.Substring(7), out v) || v < 0 || v > 100) return "{\"ok\":false,\"error\":\"volume must be 0-100\"}";
                Marshal.ThrowExceptionForHR(ep.SetMasterVolumeLevelScalar(v / 100f, ref CoreAudio.NoContext));
                // Raising the volume implies the user wants to hear it.
                if (v > 0) Marshal.ThrowExceptionForHR(ep.SetMute(false, ref CoreAudio.NoContext));
            }
            else if (cmd.StartsWith("mute "))
                Marshal.ThrowExceptionForHR(ep.SetMute(cmd.Substring(5).Trim() == "1", ref CoreAudio.NoContext));
            float level;
            bool muted;
            Marshal.ThrowExceptionForHR(ep.GetMasterVolumeLevelScalar(out level));
            Marshal.ThrowExceptionForHR(ep.GetMute(out muted));
            return "{\"ok\":true,\"volume\":" + ((int)Math.Round(level * 100)).ToString() + ",\"muted\":" + (muted ? "true" : "false") + "}";
        }
        finally { Marshal.ReleaseComObject(ep); }
    }

    public static int Main(string[] args)
    {
        Console.OutputEncoding = new UTF8Encoding(false);
        Console.InputEncoding = new UTF8Encoding(false);
        if (args.Length > 0)
        {
            var a = string.Join(" ", args);
            Console.WriteLine(a == "now" ? Now() : (a == "vol" || a.StartsWith("setvol ") || a.StartsWith("mute ")) ? Volume(a) : Control(a));
            return 0;
        }
        string line;
        while ((line = Console.ReadLine()) != null)
        {
            var cmd = line.Trim();
            if (cmd == "quit") break;
            string reply;
            try
            {
                if (cmd == "now") reply = Now();
                else if (cmd == "reset") { lastKey = null; reply = "{\"ok\":true}"; }
                else if (cmd == "vol" || cmd.StartsWith("setvol ") || cmd.StartsWith("mute ")) reply = Volume(cmd);
                else reply = Control(cmd);
            }
            catch (Exception e)
            {
                if (!cmd.StartsWith("vol") && !cmd.StartsWith("setvol") && !cmd.StartsWith("mute")) manager = null;
                reply = "{\"ok\":false,\"error\":" + Esc(e.GetBaseException().Message) + "}";
            }
            Console.WriteLine(reply);
            Console.Out.Flush();
        }
        return 0;
    }
}

/// Minimal Windows Core Audio (MMDevice API) interop: master volume and mute of
/// the default render endpoint — the same control as the taskbar volume slider.
static class CoreAudio
{
    public static Guid NoContext = Guid.Empty;
    static Guid IID_IAudioEndpointVolume = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A");
    const int CLSCTX_ALL = 23;
    const int eRender = 0, eMultimedia = 1;

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    class MMDeviceEnumerator { }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator
    {
        [PreserveSig] int EnumAudioEndpoints(int dataFlow, int stateMask, out IntPtr devices);
        [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice device);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice
    {
        [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
    }

    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IAudioEndpointVolume
    {
        [PreserveSig] int RegisterControlChangeNotify(IntPtr notify);
        [PreserveSig] int UnregisterControlChangeNotify(IntPtr notify);
        [PreserveSig] int GetChannelCount(out uint count);
        [PreserveSig] int SetMasterVolumeLevel(float levelDB, ref Guid eventContext);
        [PreserveSig] int SetMasterVolumeLevelScalar(float level, ref Guid eventContext);
        [PreserveSig] int GetMasterVolumeLevel(out float levelDB);
        [PreserveSig] int GetMasterVolumeLevelScalar(out float level);
        [PreserveSig] int SetChannelVolumeLevel(uint channel, float levelDB, ref Guid eventContext);
        [PreserveSig] int SetChannelVolumeLevelScalar(uint channel, float level, ref Guid eventContext);
        [PreserveSig] int GetChannelVolumeLevel(uint channel, out float levelDB);
        [PreserveSig] int GetChannelVolumeLevelScalar(uint channel, out float level);
        [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid eventContext);
        [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }

    /// The default output device is re-resolved each call, so switching speakers/headphones just works.
    public static IAudioEndpointVolume Endpoint()
    {
        var enumerator = (IMMDeviceEnumerator)new MMDeviceEnumerator();
        try
        {
            IMMDevice device;
            Marshal.ThrowExceptionForHR(enumerator.GetDefaultAudioEndpoint(eRender, eMultimedia, out device));
            object o;
            Marshal.ThrowExceptionForHR(device.Activate(ref IID_IAudioEndpointVolume, CLSCTX_ALL, IntPtr.Zero, out o));
            Marshal.ReleaseComObject(device);
            return (IAudioEndpointVolume)o;
        }
        finally { Marshal.ReleaseComObject(enumerator); }
    }
}
