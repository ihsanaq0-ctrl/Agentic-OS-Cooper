import { exec, execFile } from "child_process";
import { randomUUID } from "crypto";
import { getSetting, setSetting } from "../db.js";
import { sendEmail } from "../mail/sender.js";

// Pending approvals queue: requestId -> { id, tool, args, summary, createdAt, status }
const pendingApprovals = new Map();

// Clean up expired approvals (> 2 minutes)
const approvalCleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [id, req] of pendingApprovals.entries()) {
    if (now - req.createdAt > 120000) {
      pendingApprovals.delete(id);
    }
  }
}, 30000);
if (typeof approvalCleanupTimer.unref === "function") approvalCleanupTimer.unref();

/**
 * Check whether system automation mode is enabled
 */
export function isSystemModeEnabled() {
  const val = getSetting("system_access_enabled");
  return val === "1" || val === "true" || val === true;
}

/**
 * Set system automation mode status
 */
export function setSystemModeEnabled(enabled) {
  setSetting("system_access_enabled", enabled ? "1" : "0");
  return isSystemModeEnabled();
}

/**
 * Determines if a system command poses a security risk, runs scripts,
 * modifies system files, or changes system/network/registry configurations.
 */
export function isHighRiskCommand(commandStr) {
  const cmd = String(commandStr || "").trim();
  if (!cmd) return false;

  // Running script files (.ps1, .bat, .cmd, .vbs, .sh, .py, .reg)
  if (/\b\w+\.(ps1|bat|cmd|vbs|sh|reg)\b/i.test(cmd)) return true;
  if (/powershell(\.exe)?\s+(-executionpolicy|-file|-command|-c)\b/i.test(cmd)) return true;
  if (/\b(cscript|wscript|bash|sh|zsh)\b/i.test(cmd)) return true;

  // Modifying or touching sensitive system paths / files
  if (/[\\/](windows|system32|syswow64|program\s*files|appdata[\\/]roaming[\\/]microsoft[\\/]windows[\\/]start\s*menu|boot)[\\/]/i.test(cmd)) return true;

  // Destructive file / disk operations
  if (/\b(format|diskpart|vssadmin|bcdedit)\b/i.test(cmd)) return true;
  if (/\b(del|erase|rd|rmdir|rm)\b.*(\/s|\/q|-r|-f|--force)/i.test(cmd)) return true;
  if (/\b(Remove-Item|Clear-Item|Clear-Content)\b.*(-Recurse|-Force)/i.test(cmd)) return true;

  // System, security, and registry configuration changes
  if (/\b(reg\s+(add|delete|import|restore|copy|save)|regedit)\b/i.test(cmd)) return true;
  if (/\b(netsh|sc\s+(config|create|delete|start|stop)|net\s+(user|localgroup|share|stop|start))\b/i.test(cmd)) return true;
  if (/\b(icacls|takeown|attrib\s+[+-][shr])\b/i.test(cmd)) return true;
  if (/\b(setx|Set-ExecutionPolicy|Disable-NetFirewallRule|Enable-NetFirewallRule)\b/i.test(cmd)) return true;

  return false;
}

/**
 * Register a tool call that requires explicit Human-In-The-Loop approval
 */
export function requestApproval(tool, args, summary) {
  const id = randomUUID().slice(0, 8);
  const record = {
    id,
    tool,
    args,
    summary,
    createdAt: Date.now(),
    status: "pending",
  };
  pendingApprovals.set(id, record);
  return record;
}

/**
 * Retrieve a pending approval record
 */
export function getPendingApproval(id) {
  return pendingApprovals.get(id);
}

/**
 * Retrieve the latest pending approval record (for gestural Thumbs Up/Down)
 */
export function getLatestPendingApproval() {
  const entries = Array.from(pendingApprovals.values());
  return entries.length > 0 ? entries[entries.length - 1] : null;
}

/**
 * Windows system volume adjustment via virtual keystrokes
 * @param {"up"|"down"|"mute"} action
 */
export async function adjustVolume(action = "up") {
  const act = String(action).toLowerCase();
  if (process.platform !== "win32") {
    return { ok: true, action: act, platform: process.platform, simulated: true };
  }
  // Virtual key codes: 0xAF = Volume Up, 0xAE = Volume Down, 0xAD = Volume Mute
  const vkCode = act === "mute" ? "0xAD" : (act === "down" ? "0xAE" : "0xAF");
  const cmd = `powershell -NoProfile -Command "$w = New-Object -ComObject WScript.Shell; $w.SendKeys([char]${vkCode})"`;
  await runCommand(cmd);
  return { ok: true, action: act };
}

/**
 * Approve and execute a pending tool call
 */
export async function executeApproval(id) {
  const record = pendingApprovals.get(id);
  if (!record) {
    throw new Error("Approval request not found or expired.");
  }
  pendingApprovals.delete(id);

  let result;
  if (record.tool === "launch_software") {
    result = await launchSoftware(record.args.app_name);
  } else if (record.tool === "open_browser") {
    result = await openBrowser(record.args.url);
  } else if (record.tool === "power_control") {
    result = await powerControl(record.args.action, record.args.delay_seconds);
  } else if (record.tool === "run_system_command") {
    result = await runCommand(record.args.command);
  } else if (record.tool === "send_email") {
    result = await sendEmail(record.args);
  } else {
    throw new Error(`Unknown system tool: ${record.tool}`);
  }

  return { approved: true, tool: record.tool, result };
}

/**
 * Deny and cancel a pending tool call
 */
export function denyApproval(id) {
  const record = pendingApprovals.get(id);
  if (record) {
    pendingApprovals.delete(id);
    return { denied: true, tool: record.tool, summary: record.summary };
  }
  return { denied: true, message: "Request already dismissed" };
}

/**
 * Common app aliases for Windows
 */
const APP_ALIASES = {
  chrome: "chrome",
  "google chrome": "chrome",
  browser: "chrome",
  edge: "msedge",
  "microsoft edge": "msedge",
  brave: "brave",
  firefox: "firefox",
  code: "code",
  "vs code": "code",
  vscode: "code",
  "visual studio code": "code",
  notepad: "notepad",
  calculator: "calc",
  calc: "calc",
  paint: "mspaint",
  mspaint: "mspaint",
  spotify: "spotify",
  terminal: "wt",
  "windows terminal": "wt",
  cmd: "cmd",
  powershell: "powershell",
  explorer: "explorer",
  "file explorer": "explorer",
  vlc: "vlc",
  taskmgr: "taskmgr",
  "task manager": "taskmgr",
  word: "winword",
  excel: "excel",
  powerpoint: "powerpnt",
  settings: "ms-settings:",
  "windows settings": "ms-settings:",
  control: "control",
  "control panel": "control",
};

const PROCESS_NAMES = {
  chrome: ["chrome"],
  "google chrome": ["chrome"],
  browser: ["chrome", "msedge", "brave", "firefox"],
  edge: ["msedge"],
  "microsoft edge": ["msedge"],
  brave: ["brave"],
  firefox: ["firefox"],
  notepad: ["notepad"],
  code: ["Code"],
  "vs code": ["Code"],
  vscode: ["Code"],
  "visual studio code": ["Code"],
  terminal: ["WindowsTerminal", "wt", "powershell", "pwsh", "cmd"],
  "windows terminal": ["WindowsTerminal", "wt", "powershell", "pwsh"],
  explorer: ["explorer"],
  "file explorer": ["explorer"],
  calculator: ["CalculatorApp", "Calculator", "win32calc", "calc", "ApplicationFrameHost"],
  calc: ["CalculatorApp", "Calculator", "win32calc", "calc", "ApplicationFrameHost"],
  settings: ["SystemSettings", "ApplicationFrameHost"],
  "windows settings": ["SystemSettings", "ApplicationFrameHost"],
  spotify: ["Spotify"],
  vlc: ["vlc"],
  discord: ["Discord"],
  cmd: ["cmd"],
  powershell: ["powershell", "pwsh"],
};

const WIN32_TYPE_CSHARP = `
using System;
using System.Runtime.InteropServices;
public static class CooperWin32 {
  [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
  public static void FocusWindow(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return;
    if (IsIconic(hWnd)) ShowWindowAsync(hWnd, 9);
    IntPtr fg = GetForegroundWindow();
    uint pid;
    uint fgThread = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out pid) : 0;
    uint curThread = GetCurrentThreadId();
    uint targetThread = GetWindowThreadProcessId(hWnd, out pid);
    if (fgThread != 0 && fgThread != curThread) AttachThreadInput(curThread, fgThread, true);
    if (targetThread != 0 && targetThread != curThread) AttachThreadInput(curThread, targetThread, true);
    BringWindowToTop(hWnd);
    SetForegroundWindow(hWnd);
    if (targetThread != 0 && targetThread != curThread) AttachThreadInput(curThread, targetThread, false);
    if (fgThread != 0 && fgThread != curThread) AttachThreadInput(curThread, fgThread, false);
  }
}
`;

function runPsScript(script, { sta = false, timeout = 12000 } = {}) {
  return new Promise((resolve, reject) => {
    const encoded = Buffer.from(script, "utf16le").toString("base64");
    const args = ["-NoProfile", "-NonInteractive"];
    if (sta) args.push("-STA");
    args.push("-EncodedCommand", encoded);
    execFile("powershell.exe", args, { timeout, maxBuffer: 1024 * 512 }, (err, stdout, stderr) => {
      if (err) {
        const msg = (stderr || err.message || "").trim();
        return reject(new Error(msg || `PowerShell exited with code ${err.code}`));
      }
      resolve({ stdout: (stdout || "").trim(), stderr: (stderr || "").trim() });
    });
  });
}

function resolveProcessCandidates(appName = "") {
  const raw = String(appName || "").trim().toLowerCase();
  if (!raw || raw === "active" || raw === "current" || raw === "window") return [];
  if (PROCESS_NAMES[raw]) return PROCESS_NAMES[raw];
  const alias = APP_ALIASES[raw];
  const clean = raw.replace(/\.exe$/i, "").replace(/[^a-zA-Z0-9_\-. ]/g, "").trim();
  return Array.from(new Set([alias, clean].filter(Boolean)));
}

/**
 * Open a URL in default browser safely on Windows without query-string escaping bugs
 */
export function openBrowser(targetUrl) {
  return new Promise((resolve, reject) => {
    let cleanUrl = String(targetUrl || "").trim();
    if (!cleanUrl) return reject(new Error("URL is required"));
    if (!/^https?:\/\//i.test(cleanUrl)) {
      cleanUrl = `https://${cleanUrl}`;
    }

    // Fix hallucinated YouTube watch URLs (e.g., watch?v=starboy)
    const ytWatchMatch = cleanUrl.match(/youtube\.com\/watch\?v=([a-zA-Z0-9_-]+)/i);
    if (ytWatchMatch) {
      const vidId = ytWatchMatch[1];
      if (vidId.length !== 11) {
        cleanUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(vidId.replace(/_/g, " "))}`;
      }
    }

    if (process.platform !== "win32") {
      return resolve({ opened: true, url: cleanUrl, message: `Opened ${cleanUrl} in browser` });
    }

    const urlB64 = Buffer.from(cleanUrl, "utf8").toString("base64");
    const script = `
      $u = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${urlB64}'))
      Start-Process -FilePath $u
    `;
    runPsScript(script, { timeout: 10000 })
      .then(() => resolve({ opened: true, url: cleanUrl, message: `Opened ${cleanUrl} in browser` }))
      .catch((err) => reject(new Error(`Failed to open browser: ${err.message}`)));
  });
}

/**
 * Scrapes the top matching video ID from YouTube search results
 */
export async function fetchYouTubeVideoId(query) {
  try {
    const clean = String(query || "").trim();
    if (!clean) return null;
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(clean)}`;
    const res = await fetch(searchUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const match = html.match(/\/watch\?v=([a-zA-Z0-9_-]{11})/);
    if (match && match[1]) return match[1];
    const jsonMatch = html.match(/"videoId":"([a-zA-Z0-9_-]{11})"/);
    if (jsonMatch && jsonMatch[1]) return jsonMatch[1];
    return null;
  } catch {
    return null;
  }
}

/**
 * Directly plays a song/video on YouTube in the default browser
 */
export async function playYouTube(query) {
  const clean = String(query || "").trim();
  if (!clean) return openBrowser("https://www.youtube.com");

  const videoId = await fetchYouTubeVideoId(clean);
  const playUrl = videoId
    ? `https://www.youtube.com/watch?v=${videoId}&autoplay=1`
    : `https://www.youtube.com/results?search_query=${encodeURIComponent(clean)}`;
  const result = await openBrowser(playUrl);
  return { ...result, videoId, message: `Playing "${clean}" on YouTube` };
}

/**
 * Launch an installed application on Windows 10 & Windows 11
 * (resolves PATH, Windows 10 wt->powershell fallback, Registry App Paths, and LocalAppData\Programs)
 */
export function launchSoftware(appName) {
  return new Promise((resolve, reject) => {
    const raw = String(appName || "").trim().toLowerCase();
    if (!raw) return reject(new Error("Application name is required"));

    const executable = APP_ALIASES[raw] || raw.replace(/[^a-zA-Z0-9_\-.:]/g, "");
    if (!executable) return reject(new Error(`Invalid application name: "${appName}"`));

    if (process.platform !== "win32") {
      if (!APP_ALIASES[raw]) {
        return reject(new Error(`Failed to launch "${appName}": executable not found`));
      }
      return resolve({ launched: true, app: executable, message: `Launched ${appName}` });
    }

    const appB64 = Buffer.from(executable, "utf8").toString("base64");
    const script = `
      $app = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${appB64}'))
      if ($app -eq 'wt' -and -not (Get-Command 'wt.exe' -ErrorAction SilentlyContinue)) {
        $app = 'powershell.exe'
      }
      $resolved = $app
      if (-not ($app -like '*:*') -and -not (Get-Command $app -ErrorAction SilentlyContinue)) {
        $exeName = if ($app.EndsWith('.exe')) { $app } else { "$app.exe" }
        $regPaths = @(
          "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\$exeName",
          "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\$exeName"
        )
        foreach ($rp in $regPaths) {
          if (Test-Path $rp) {
            $val = (Get-ItemProperty -Path $rp -ErrorAction SilentlyContinue).'(default)'
            if ($val -and (Test-Path $val)) { $resolved = $val; break }
          }
        }
        if ($resolved -eq $app -and $app -ieq 'code') {
          $vsPath = Join-Path $env:LOCALAPPDATA 'Programs\\Microsoft VS Code\\Code.exe'
          if (Test-Path $vsPath) { $resolved = $vsPath }
        }
      }
      Start-Process -FilePath $resolved -ErrorAction Stop
    `;
    runPsScript(script, { timeout: 10000 })
      .then(() => resolve({ launched: true, app: executable, message: `Launched ${appName}` }))
      .catch((err) => reject(new Error(`Failed to launch "${appName}": ${err.message}`)));
  });
}

/**
 * Control visible Windows desktop windows (minimize, maximize, restore, focus, close, minimize_all)
 */
export async function windowControl(action = "minimize", appName = "") {
  const act = String(action || "minimize").trim().toLowerCase();
  const validActions = new Set(["minimize", "maximize", "restore", "focus", "close", "minimize_all"]);
  if (!validActions.has(act)) {
    throw new Error(`Unsupported window action "${action}". Use minimize, maximize, restore, focus, close, or minimize_all.`);
  }

  if (process.platform !== "win32") {
    if (act === "minimize_all" || String(appName).trim().toLowerCase() === "all") {
      return { success: true, action: "minimize_all", message: "Minimized all open windows." };
    }
    const rawTarget = String(appName || "").trim().toLowerCase();
    if (rawTarget && rawTarget !== "active" && rawTarget !== "current" && rawTarget !== "window" && !APP_ALIASES[rawTarget]) {
      throw new Error(`No visible window found for "${appName}".`);
    }
    return {
      success: true,
      action: act,
      process: appName || "active",
      title: appName || "Active Window",
      message: `${act} executed on ${appName || "active window"}.`,
    };
  }

  if (act === "minimize_all" || String(appName).trim().toLowerCase() === "all") {
    await runPsScript(`(New-Object -ComObject Shell.Application).MinimizeAll()`);
    return { success: true, action: "minimize_all", message: "Minimized all open windows." };
  }

  const candidates = resolveProcessCandidates(appName);
  const candidatesJsonB64 = Buffer.from(JSON.stringify(candidates), "utf8").toString("base64");
  const filterB64 = Buffer.from(String(appName || "").trim(), "utf8").toString("base64");

  const script = `
    Add-Type -TypeDefinition @"
    ${WIN32_TYPE_CSHARP}
"@
    $candidates = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${candidatesJsonB64}')) | ConvertFrom-Json
    $filter = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${filterB64}')).ToLower()
    $hwnd = [IntPtr]::Zero
    $matchedTitle = ""
    $matchedProc = ""

    if (-not $filter -or $filter -eq "active" -or $filter -eq "current" -or $filter -eq "window") {
      $hwnd = [CooperWin32]::GetForegroundWindow()
      if ($hwnd -ne [IntPtr]::Zero) { $matchedProc = "foreground" }
    } else {
      $all = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 }
      $hit = $null
      foreach ($c in $candidates) {
        $hit = $all | Where-Object { $_.ProcessName -ieq $c } | Select-Object -First 1
        if ($hit) { break }
      }
      if (-not $hit) {
        $hit = $all | Where-Object { $_.ProcessName.ToLower().Contains($filter) -or $_.MainWindowTitle.ToLower().Contains($filter) } | Select-Object -First 1
      }
      if ($hit) {
        $hwnd = $hit.MainWindowHandle
        $matchedProc = $hit.ProcessName
        $matchedTitle = $hit.MainWindowTitle
      }
    }

    if ($hwnd -eq [IntPtr]::Zero) {
      @{ success = $false; found = $false; error = "No visible window found for '$filter'" } | ConvertTo-Json -Compress
      exit 0
    }

    switch ('${act}') {
      'minimize' { [void][CooperWin32]::ShowWindowAsync($hwnd, 6) }
      'maximize' { [CooperWin32]::FocusWindow($hwnd); [void][CooperWin32]::ShowWindowAsync($hwnd, 3) }
      'restore'  { [void][CooperWin32]::ShowWindowAsync($hwnd, 9); [CooperWin32]::FocusWindow($hwnd) }
      'focus'    { [CooperWin32]::FocusWindow($hwnd) }
      'close'    { [void][CooperWin32]::PostMessage($hwnd, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) }
    }

    @{ success = $true; found = $true; action = '${act}'; process = $matchedProc; title = $matchedTitle } | ConvertTo-Json -Compress
  `;

  const { stdout } = await runPsScript(script, { timeout: 10000 });
  const parsed = JSON.parse(stdout || "{}");
  if (!parsed.found || !parsed.success) {
    throw new Error(parsed.error || `No matching visible window found for "${appName || "active window"}".`);
  }
  return {
    success: true,
    action: act,
    process: parsed.process || appName || "active",
    title: parsed.title || "",
    message: `${act} executed on ${parsed.process || appName || "active window"}.`,
  };
}

/**
 * Focus (or launch) a Windows app and type UTF-8 text cleanly via clipboard paste (^v)
 */
export async function typeText({ text, app = "", pressEnter = false, launchIfClosed = true } = {}) {
  const value = String(text ?? "");
  if (!value) throw new Error("Text to type is required");

  const targetApp = String(app || "").trim();
  if (process.platform !== "win32") {
    return {
      success: true,
      app: targetApp || "active",
      typedChars: value.length,
      message: `Typed text into ${targetApp || "active window"}.`,
    };
  }

  const candidates = resolveProcessCandidates(targetApp);
  const alias = APP_ALIASES[targetApp.toLowerCase()] || targetApp.replace(/[^a-zA-Z0-9_\-.]/g, "");
  const textB64 = Buffer.from(value, "utf8").toString("base64");
  const candidatesB64 = Buffer.from(JSON.stringify(candidates), "utf8").toString("base64");
  const aliasB64 = Buffer.from(alias, "utf8").toString("base64");

  const script = `
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -TypeDefinition @"
    ${WIN32_TYPE_CSHARP}
"@
    $text = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${textB64}'))
    $candidates = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${candidatesB64}')) | ConvertFrom-Json
    $alias = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${aliasB64}'))
    $hwnd = [IntPtr]::Zero
    $procName = ""

    function Find-TargetWindow {
      $all = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 }
      foreach ($c in $candidates) {
        $m = $all | Where-Object { $_.ProcessName -ieq $c } | Select-Object -First 1
        if ($m) { return $m }
      }
      if ($alias) {
        $m = $all | Where-Object { $_.ProcessName.ToLower().Contains($alias.ToLower()) -or $_.MainWindowTitle.ToLower().Contains($alias.ToLower()) } | Select-Object -First 1
        if ($m) { return $m }
      }
      return $null
    }

    if ($candidates.Count -gt 0 -or $alias) {
      $win = Find-TargetWindow
      if (-not $win -and ${launchIfClosed ? "$true" : "$false"} -and $alias) {
        try { Start-Process -FilePath $alias -ErrorAction Stop } catch {
          @{ success = $false; error = "Failed to launch '$alias': $($_.Exception.Message)" } | ConvertTo-Json -Compress
          exit 0
        }
        for ($i = 0; $i -lt 25; $i++) {
          Start-Sleep -Milliseconds 200
          $win = Find-TargetWindow
          if ($win) { break }
        }
        if ($win) { Start-Sleep -Milliseconds 350 }
      }
      if (-not $win) {
        @{ success = $false; error = "Could not find or focus window for '$alias'" } | ConvertTo-Json -Compress
        exit 0
      }
      $hwnd = $win.MainWindowHandle
      $procName = $win.ProcessName
      [CooperWin32]::FocusWindow($hwnd)
      Start-Sleep -Milliseconds 180
    } else {
      $hwnd = [CooperWin32]::GetForegroundWindow()
      $procName = "active"
    }

    [System.Windows.Forms.Clipboard]::SetText($text)
    Start-Sleep -Milliseconds 80
    $wshell = New-Object -ComObject WScript.Shell
    $wshell.SendKeys("^v")
    ${pressEnter ? 'Start-Sleep -Milliseconds 60; $wshell.SendKeys("{ENTER}")' : ""}

    @{ success = $true; app = $procName; chars = $text.Length } | ConvertTo-Json -Compress
  `;

  const { stdout } = await runPsScript(script, { sta: true, timeout: 15000 });
  const parsed = JSON.parse(stdout || "{}");
  if (!parsed.success) {
    throw new Error(parsed.error || "Failed to type text into target window.");
  }
  return {
    success: true,
    app: parsed.app || targetApp || "active",
    typedChars: parsed.chars || value.length,
    message: `Typed text into ${parsed.app || targetApp || "active window"}.`,
  };
}

/**
 * Fast desktop browser control on the user's open browser (search, open URL, new/close/switch tabs, refresh, back, forward)
 */
export async function browserControl({ action = "new_tab", query = "", url = "" } = {}) {
  const act = String(action || "new_tab").trim().toLowerCase();
  const q = String(query || "").trim();
  const targetUrl = String(url || "").trim();

  if (act === "search") {
    if (!q) throw new Error("Search query is required");
    const searchUrl = /youtube/i.test(targetUrl)
      ? `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`
      : `https://www.google.com/search?q=${encodeURIComponent(q)}`;
    const res = await openBrowser(searchUrl);
    return { success: true, action: "search", query: q, url: res.url, message: `Searched for "${q}" in browser.` };
  }

  if (act === "open_url" || ((act === "new_tab") && (targetUrl || q))) {
    const dest = targetUrl || `https://www.google.com/search?q=${encodeURIComponent(q)}`;
    const res = await openBrowser(dest);
    return { success: true, action: act, url: res.url, message: res.message };
  }

  const KEY_MAP = {
    new_tab: "^t",
    close_tab: "^w",
    next_tab: "^{TAB}",
    prev_tab: "^+{TAB}",
    refresh: "{F5}",
    back: "%{LEFT}",
    forward: "%{RIGHT}",
  };
  const sendKey = KEY_MAP[act];
  if (!sendKey && act !== "focus") {
    throw new Error(`Unsupported browser action "${action}".`);
  }

  if (process.platform !== "win32") {
    return {
      success: true,
      action: act,
      browser: "chromium",
      message: `Executed browser ${act}.`,
    };
  }

  const script = `
    Add-Type -TypeDefinition @"
    ${WIN32_TYPE_CSHARP}
"@
    $browsers = @('chrome', 'msedge', 'brave', 'firefox')
    $win = $null
    foreach ($b in $browsers) {
      $win = Get-Process -Name $b -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
      if ($win) { break }
    }
    if (-not $win) {
      @{ found = $false; error = "No open browser window found" } | ConvertTo-Json -Compress
      exit 0
    }
    [CooperWin32]::FocusWindow($win.MainWindowHandle)
    Start-Sleep -Milliseconds 160
    ${sendKey ? `$wshell = New-Object -ComObject WScript.Shell; $wshell.SendKeys('${sendKey}')` : ""}
    @{ found = $true; success = $true; browser = $win.ProcessName; action = '${act}' } | ConvertTo-Json -Compress
  `;

  const { stdout } = await runPsScript(script, { timeout: 10000 });
  const parsed = JSON.parse(stdout || "{}");
  if (!parsed.found) {
    if (act === "new_tab") {
      const res = await openBrowser("https://www.google.com");
      return { success: true, action: "new_tab", url: res.url, message: "Opened a new browser tab." };
    }
    throw new Error(parsed.error || "No open browser window found.");
  }
  return {
    success: true,
    action: act,
    browser: parsed.browser,
    message: `Executed browser ${act} in ${parsed.browser}.`,
  };
}

/**
 * Run a safe bounded system command with timeout
 */
export function runCommand(commandStr) {
  return new Promise((resolve, reject) => {
    const cmd = String(commandStr || "").trim();
    if (!cmd) return reject(new Error("Command string is required"));

    exec(cmd, { timeout: 15000, maxBuffer: 1024 * 512 }, (err, stdout, stderr) => {
      if (err) return reject(new Error(`Command failed: ${err.message}`));
      resolve({ stdout: stdout.slice(0, 1000), stderr: stderr.slice(0, 500) });
    });
  });
}

/**
 * Windows power management (shutdown, restart, sleep, lock, abort)
 */
export function powerControl(action, delaySeconds = 5) {
  return new Promise((resolve, reject) => {
    const act = String(action || "").trim().toLowerCase();
    let cmd = "";
    let message = "";

    switch (act) {
      case "shutdown":
      case "poweroff":
        cmd = `shutdown /s /t ${Math.max(1, Number(delaySeconds) || 5)} /c "Shutdown initiated by Agentic OS Cooper"`;
        message = `Initiating PC shutdown in ${delaySeconds} seconds.`;
        break;
      case "restart":
      case "reboot":
        cmd = `shutdown /r /t ${Math.max(1, Number(delaySeconds) || 5)} /c "Restart initiated by Agentic OS Cooper"`;
        message = `Initiating PC restart in ${delaySeconds} seconds.`;
        break;
      case "lock":
      case "lock_screen":
        cmd = `rundll32.exe user32.dll,LockWorkStation`;
        message = "Screen locked.";
        break;
      case "sleep":
      case "hibernate":
        cmd = `rundll32.exe powrprof.dll,SetSuspendState 0,1,0`;
        message = "Putting PC to sleep.";
        break;
      case "abort":
      case "abort_shutdown":
      case "cancel":
        cmd = `shutdown /a`;
        message = "Scheduled shutdown/restart cancelled.";
        break;
      default:
        return reject(new Error(`Unsupported power action: ${action}. Use shutdown, restart, sleep, lock, or abort.`));
    }

    exec(cmd, { shell: "cmd.exe" }, (err) => {
      if (err) return reject(new Error(`Power action failed: ${err.message}`));
      resolve({ success: true, action: act, message });
    });
  });
}

