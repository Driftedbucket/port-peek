# Long-lived scan helper. Writes "ready", then answers every line on stdin with one line of JSON.
#
# Windows has no command that reports another process's working directory, and that directory is the
# best clue to which project a dev server belongs to. It is read from the process's own parameter
# block (PEB), read-only. Compiling this once and keeping it running makes each scan take milliseconds.
$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class PortPeek {
  [DllImport("iphlpapi.dll")]
  static extern uint GetExtendedTcpTable(IntPtr table, ref int size, bool sort, int family, int cls, int reserved);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
  static extern bool Process32FirstW(IntPtr snapshot, ref Entry entry);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
  static extern bool Process32NextW(IntPtr snapshot, ref Entry entry);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
  [DllImport("kernel32.dll")]
  static extern bool CloseHandle(IntPtr handle);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
  static extern bool QueryFullProcessImageNameW(IntPtr process, int flags, StringBuilder name, ref int size);
  [DllImport("kernel32.dll")]
  static extern bool GetProcessTimes(IntPtr process, out long created, out long exited, out long kernel, out long user);
  [DllImport("kernel32.dll")]
  static extern bool ReadProcessMemory(IntPtr process, IntPtr address, byte[] buffer, IntPtr size, out IntPtr read);
  [DllImport("ntdll.dll")]
  static extern int NtQueryInformationProcess(IntPtr process, int cls, IntPtr[] info, int size, out int returned);

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct Entry {
    public uint size, usage, pid;
    public IntPtr heap;
    public uint module, threads, parent;
    public int priority;
    public uint flags;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string exe;
  }

  class Proc { public uint pid, parent; public string name; }

  const int AF_INET = 2, AF_INET6 = 23, LISTENERS_WITH_PID = 3;
  const uint QUERY = 0x0400, QUERY_LIMITED = 0x1000, VM_READ = 0x0010;

  public static string Scan() {
    var wanted = new HashSet<uint>();
    var json = new StringBuilder("{\"listeners\":[");
    bool first = true;
    Listeners(AF_INET, json, wanted, ref first);
    Listeners(AF_INET6, json, wanted, ref first);
    json.Append("],\"processes\":[");

    var procs = Snapshot();
    // A socket can outlive its owner when a child inherited it. Those children hold the port.
    foreach (var p in procs.Values)
      if (!procs.ContainsKey(p.parent) && wanted.Contains(p.parent)) wanted.Add(p.pid);
    // Ancestors tell us what launched a server (npm, nodemon...).
    foreach (uint pid in new List<uint>(wanted)) {
      uint at = pid;
      Proc p;
      for (int depth = 0; depth < 8 && procs.TryGetValue(at, out p) && p.parent != at; depth++) {
        wanted.Add(at);
        at = p.parent;
      }
    }
    first = true;
    foreach (uint pid in wanted) {
      Proc p;
      if (!procs.TryGetValue(pid, out p)) continue;
      if (!first) json.Append(',');
      first = false;
      Describe(p, json);
    }
    return json.Append("]}").ToString();
  }

  static void Listeners(int family, StringBuilder json, HashSet<uint> wanted, ref bool first) {
    int size = 0;
    GetExtendedTcpTable(IntPtr.Zero, ref size, false, family, LISTENERS_WITH_PID, 0);
    IntPtr table = IntPtr.Zero;
    try {
      uint result = 122; // ERROR_INSUFFICIENT_BUFFER: the table may grow between the two calls
      for (int tries = 0; tries < 5 && result == 122; tries++) {
        if (table != IntPtr.Zero) Marshal.FreeHGlobal(table);
        size += 1024;
        table = Marshal.AllocHGlobal(size);
        result = GetExtendedTcpTable(table, ref size, false, family, LISTENERS_WITH_PID, 0);
      }
      if (result != 0) throw new Exception("GetExtendedTcpTable failed with code " + result);
      int count = Marshal.ReadInt32(table);
      bool v4 = family == AF_INET;
      int rowSize = v4 ? 24 : 56;
      for (int i = 0; i < count; i++) {
        int row = 4 + i * rowSize;
        var address = new byte[v4 ? 4 : 16];
        Marshal.Copy(IntPtr.Add(table, row + (v4 ? 4 : 0)), address, 0, address.Length);
        int portAt = row + (v4 ? 8 : 20);
        int port = (Marshal.ReadByte(table, portAt) << 8) | Marshal.ReadByte(table, portAt + 1);
        uint pid = (uint)Marshal.ReadInt32(table, row + (v4 ? 20 : 52));
        wanted.Add(pid);
        if (!first) json.Append(',');
        first = false;
        json.Append("{\"port\":").Append(port).Append(",\"pid\":").Append(pid).Append(",\"address\":");
        Str(json, new System.Net.IPAddress(address).ToString());
        json.Append('}');
      }
    } finally {
      if (table != IntPtr.Zero) Marshal.FreeHGlobal(table);
    }
  }

  static Dictionary<uint, Proc> Snapshot() {
    var procs = new Dictionary<uint, Proc>();
    IntPtr snapshot = CreateToolhelp32Snapshot(2, 0);
    if (snapshot == new IntPtr(-1)) throw new Exception("process snapshot failed");
    try {
      var entry = new Entry();
      entry.size = (uint)Marshal.SizeOf(typeof(Entry));
      for (bool ok = Process32FirstW(snapshot, ref entry); ok; ok = Process32NextW(snapshot, ref entry))
        procs[entry.pid] = new Proc { pid = entry.pid, parent = entry.parent, name = entry.exe };
    } finally {
      CloseHandle(snapshot);
    }
    return procs;
  }

  static void Describe(Proc p, StringBuilder json) {
    string exe = null, command = null, cwd = null;
    long started = 0;
    // Processes of other users refuse VM_READ; some still allow the limited query.
    IntPtr h = OpenProcess(QUERY | VM_READ, false, p.pid);
    bool readable = h != IntPtr.Zero;
    if (!readable) h = OpenProcess(QUERY_LIMITED, false, p.pid);
    if (h != IntPtr.Zero) {
      try {
        var name = new StringBuilder(2048);
        int size = name.Capacity;
        if (QueryFullProcessImageNameW(h, 0, name, ref size)) exe = name.ToString();
        long created, a, b, c;
        if (GetProcessTimes(h, out created, out a, out b, out c))
          started = (created - 116444736000000000L) / 10000; // FILETIME to Unix milliseconds
        if (readable && IntPtr.Size == 8) Parameters(h, out command, out cwd);
      } finally {
        CloseHandle(h);
      }
    }
    json.Append("{\"pid\":").Append(p.pid).Append(",\"ppid\":").Append(p.parent)
        .Append(",\"started\":").Append(started).Append(",\"name\":");
    Str(json, p.name);
    json.Append(",\"exe\":");
    Str(json, exe);
    json.Append(",\"command\":");
    Str(json, command);
    json.Append(",\"cwd\":");
    Str(json, cwd);
    json.Append('}');
  }

  // Offsets are those of the 64-bit PEB and RTL_USER_PROCESS_PARAMETERS.
  static void Parameters(IntPtr h, out string command, out string cwd) {
    command = cwd = null;
    var info = new IntPtr[6];
    int returned;
    if (NtQueryInformationProcess(h, 0, info, 48, out returned) != 0 || info[1] == IntPtr.Zero) return;
    byte[] pointer = Read(h, info[1].ToInt64() + 0x20, 8);
    if (pointer == null) return;
    long block = BitConverter.ToInt64(pointer, 0);
    cwd = ReadString(h, block + 0x38);
    command = ReadString(h, block + 0x70);
  }

  static string ReadString(IntPtr h, long address) {
    byte[] header = Read(h, address, 16);
    if (header == null) return null;
    int length = BitConverter.ToUInt16(header, 0);
    if (length == 0) return null;
    byte[] text = Read(h, BitConverter.ToInt64(header, 8), length);
    return text == null ? null : Encoding.Unicode.GetString(text);
  }

  static byte[] Read(IntPtr h, long address, int size) {
    var buffer = new byte[size];
    IntPtr read;
    return ReadProcessMemory(h, new IntPtr(address), buffer, new IntPtr(size), out read)
      && read.ToInt64() == size ? buffer : null;
  }

  // Everything outside printable ASCII is escaped, so the console code page cannot garble paths.
  static void Str(StringBuilder json, string value) {
    if (value == null) { json.Append("null"); return; }
    json.Append('"');
    foreach (char c in value) {
      if (c == '"' || c == '\\') json.Append('\\').Append(c);
      else if (c < 32 || c > 126) json.Append("\\u").Append(((int)c).ToString("x4"));
      else json.Append(c);
    }
    json.Append('"');
  }
}
'@

[Console]::Out.WriteLine('ready')
while ($null -ne [Console]::In.ReadLine()) {
  try {
    $answer = [PortPeek]::Scan()
  } catch {
    $answer = '{"error":' + (ConvertTo-Json -Compress ([string]$_.Exception.Message)) + '}'
  }
  [Console]::Out.WriteLine($answer)
}
