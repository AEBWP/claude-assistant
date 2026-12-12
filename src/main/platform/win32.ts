// Implementazione Windows dell'integrazione col desktop (koffi + user32/dwmapi).
import type { BrowserWindow } from 'electron';
import koffi from 'koffi';
import type { DesktopIntegration } from './desktop';

const user32 = koffi.load('user32.dll');
const kernel32 = koffi.load('kernel32.dll');
const dwmapi = koffi.load('dwmapi.dll');

const EnumWindowsProc = koffi.proto('bool __stdcall EnumWindowsProc(intptr_t hwnd, intptr_t lParam)');
const EnumWindows = user32.func('bool __stdcall EnumWindows(EnumWindowsProc *cb, intptr_t lParam)');
const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(intptr_t hwnd)');
const IsIconic = user32.func('bool __stdcall IsIconic(intptr_t hwnd)');
const GetWindow = user32.func('intptr_t __stdcall GetWindow(intptr_t hwnd, uint32_t cmd)');
const GetWindowLongPtrW = user32.func('intptr_t __stdcall GetWindowLongPtrW(intptr_t hwnd, int index)');
const GetClassNameW = user32.func('int __stdcall GetClassNameW(intptr_t hwnd, _Out_ void *buf, int max)');
const GetWindowThreadProcessId = user32.func('uint32_t __stdcall GetWindowThreadProcessId(intptr_t hwnd, _Out_ uint32_t *pid)');
const ShowWindowAsync = user32.func('bool __stdcall ShowWindowAsync(intptr_t hwnd, int cmd)');
const SetWindowPos = user32.func('bool __stdcall SetWindowPos(intptr_t hwnd, intptr_t after, int x, int y, int cx, int cy, uint32_t flags)');
const FindWindowW = user32.func('intptr_t __stdcall FindWindowW(const char16_t *cls, const char16_t *name)');
const FindWindowExW = user32.func('intptr_t __stdcall FindWindowExW(intptr_t parent, intptr_t after, const char16_t *cls, const char16_t *name)');
const SendMessageTimeoutW = user32.func('intptr_t __stdcall SendMessageTimeoutW(intptr_t hwnd, uint32_t msg, uintptr_t w, intptr_t l, uint32_t flags, uint32_t timeout, _Out_ uintptr_t *result)');
const SetParent = user32.func('intptr_t __stdcall SetParent(intptr_t child, intptr_t parent)');
koffi.struct('RECT', { left: 'int32_t', top: 'int32_t', right: 'int32_t', bottom: 'int32_t' });
const GetWindowRect = user32.func('bool __stdcall GetWindowRect(intptr_t hwnd, _Out_ RECT *rect)');
const DwmGetWindowAttribute = dwmapi.func('int32_t __stdcall DwmGetWindowAttribute(intptr_t hwnd, uint32_t attr, _Out_ void *pv, uint32_t cb)');
const MoveToAddr = kernel32.func('void __stdcall RtlMoveMemory(uintptr_t dst, const void *src, uintptr_t len)');
const MoveFromAddr = kernel32.func('void __stdcall RtlMoveMemory(_Out_ void *dst, uintptr_t src, uintptr_t len)');

const GW_OWNER = 4;
const GWL_EXSTYLE = -20;
const WS_EX_TOOLWINDOW = 0x80;
const WS_EX_NOACTIVATE = 0x08000000;
const DWMWA_CLOAKED = 14;
const SW_SHOWMINNOACTIVE = 7;
const SW_RESTORE = 9;
const HWND_BOTTOM = 1;
const SWP_NOSIZE = 0x1;
const SWP_NOMOVE = 0x2;
const SWP_NOZORDER = 0x4;
const SWP_NOACTIVATE = 0x10;
const WM_WINDOWPOSCHANGING = 0x46;
const SKIP_CLASSES = new Set(['Progman', 'WorkerW', 'Shell_TrayWnd', 'Shell_SecondaryTrayWnd', 'Windows.UI.Core.CoreWindow', 'NotifyIconOverflowWindow', 'TopLevelWindowForOverflowXamlIsland']);

const hwndOf = (win: BrowserWindow): bigint => {
  const b = win.getNativeWindowHandle();
  return b.length >= 8 ? b.readBigUInt64LE(0) : BigInt(b.readUInt32LE(0));
};

function className(h: bigint): string {
  const buf = Buffer.alloc(512);
  const n = GetClassNameW(h, buf, 256) as number;
  return buf.toString('utf16le', 0, n * 2);
}

function isCloaked(h: bigint): boolean {
  const b = Buffer.alloc(4);
  return DwmGetWindowAttribute(h, DWMWA_CLOAKED, b, 4) === 0 && b.readUInt32LE(0) !== 0;
}

function enumWindows(): bigint[] {
  const out: bigint[] = [];
  const cb = koffi.register((h: number | bigint) => {
    out.push(BigInt(h));
    return true;
  }, koffi.pointer(EnumWindowsProc));
  try {
    EnumWindows(cb, 0);
  } finally {
    koffi.unregister(cb);
  }
  return out;
}

/** La finestra del desktop (sfondo e icone): Progman o il WorkerW che ospita le icone. */
function isDesktopWindow(h: bigint): boolean {
  const c = className(h);
  if (c === 'Progman') return true;
  return c === 'WorkerW' && BigInt(FindWindowExW(h, 0, 'SHELLDLL_DefView', null) as number) !== 0n;
}

/**
 * La finestra subito sopra il desktop nell'ordine Z: la nostra va appena sotto
 * di lei, cioè sopra lo sfondo e sotto tutte le altre. (Con HWND_BOTTOM, o
 * prendendo l'ultima finestra dell'elenco, finirebbe sotto il desktop e non si
 * vedrebbe.) Restituisce 0 (HWND_TOP) se non c'è nessuna finestra sopra.
 */
function backmostAnchor(self: bigint): bigint {
  let prev = 0n;
  for (const h of enumWindows()) {
    if (h === self) continue;
    if (isDesktopWindow(h)) return prev;
    prev = h;
  }
  return BigInt(HWND_BOTTOM);
}

/** true se la finestra è sopra il desktop nell'ordine Z (per l'autodiagnosi). */
function aboveDesktop(self: bigint): boolean {
  for (const h of enumWindows()) {
    if (h === self) return true;
    if (isDesktopWindow(h)) return false;
  }
  return false;
}

export class Win32Desktop implements DesktopIntegration {
  readonly native = true;

  minimizeOthers(): unknown[] {
    const own = process.pid;
    const list: bigint[] = [];
    for (const h of enumWindows()) {
      if (!IsWindowVisible(h) || IsIconic(h)) continue;
      if (BigInt(GetWindow(h, GW_OWNER) as number) !== 0n) continue;
      const ex = Number(BigInt(GetWindowLongPtrW(h, GWL_EXSTYLE) as number) & 0xffffffffn);
      if (ex & WS_EX_TOOLWINDOW || ex & WS_EX_NOACTIVATE) continue;
      if (isCloaked(h) || SKIP_CLASSES.has(className(h))) continue;
      const pid = [0];
      GetWindowThreadProcessId(h, pid);
      if (pid[0] === own) continue;
      list.push(h);
    }
    for (const h of list) ShowWindowAsync(h, SW_SHOWMINNOACTIVE);
    return list;
  }

  restore(token: unknown[]): void {
    // EnumWindows elenca dall'alto in basso: si ripristina dal basso così l'ordine resta quello di prima.
    for (const h of [...token].reverse()) {
      try {
        if (IsIconic(h as bigint)) ShowWindowAsync(h as bigint, SW_RESTORE);
      } catch {
        // finestra chiusa nel frattempo
      }
    }
  }

  debugInfo(win: BrowserWindow): Record<string, unknown> {
    const self = hwndOf(win);
    const rect = { left: 0, top: 0, right: 0, bottom: 0 };
    GetWindowRect(self, rect);
    const order: string[] = [];
    for (const h of enumWindows()) {
      if (h !== self && !IsWindowVisible(h)) continue;
      order.push((h === self ? '>>' : '') + className(h) + (isCloaked(h) ? '(cloaked)' : ''));
    }
    return {
      visible: IsWindowVisible(self),
      iconic: IsIconic(self),
      cloaked: isCloaked(self),
      rect,
      exStyle: '0x' + (BigInt(GetWindowLongPtrW(self, GWL_EXSTYLE) as number) & 0xffffffffn).toString(16),
      zOrderVisible: order,
    };
  }

  isAboveDesktop(win: BrowserWindow): boolean | null {
    return aboveDesktop(hwndOf(win));
  }

  sendToBottom(win: BrowserWindow): void {
    const self = hwndOf(win);
    SetWindowPos(self, backmostAnchor(self), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
  }

  keepAtBottom(win: BrowserWindow): void {
    // Ogni cambio di posizione nell'ordine delle finestre viene forzato in fondo.
    const self = hwndOf(win);
    win.hookWindowMessage(WM_WINDOWPOSCHANGING, (_w, lParam) => {
      try {
        const addr = lParam.length >= 8 ? lParam.readBigUInt64LE(0) : BigInt(lParam.readUInt32LE(0));
        if (!addr) return;
        const ptr = process.arch === 'x64' || process.arch === 'arm64' ? 8 : 4;
        const flagsOff = BigInt(ptr * 2 + 16);
        const fb = Buffer.alloc(4);
        MoveFromAddr(fb, addr + flagsOff, 4n);
        const flags = fb.readUInt32LE(0);
        if (flags & SWP_NOZORDER) return;
        const anchor = backmostAnchor(self);
        const hb = Buffer.alloc(ptr);
        if (ptr === 8) hb.writeBigUInt64LE(anchor);
        else hb.writeUInt32LE(Number(anchor));
        MoveToAddr(addr + BigInt(ptr), hb, BigInt(ptr));
      } catch {
        // in caso di problemi la finestra resta dov'è
      }
    });
    this.sendToBottom(win);
  }

  attachToWallpaper(win: BrowserWindow): boolean {
    try {
      const progman = BigInt(FindWindowW('Progman', null) as number);
      if (!progman) return false;
      const res = [0];
      SendMessageTimeoutW(progman, 0x052c, 0xd, 0x1, 0, 1000, res);
      SendMessageTimeoutW(progman, 0x052c, 0, 0, 0, 1000, res);
      let worker = 0n;
      for (const h of enumWindows()) {
        if (BigInt(FindWindowExW(h, 0, 'SHELLDLL_DefView', null) as number)) {
          worker = BigInt(FindWindowExW(0, h, 'WorkerW', null) as number);
          break;
        }
      }
      // Windows 11 24H2: il WorkerW è figlio di Progman.
      if (!worker) worker = BigInt(FindWindowExW(progman, 0, 'WorkerW', null) as number);
      if (!worker) return false;
      SetParent(hwndOf(win), worker);
      return true;
    } catch {
      return false;
    }
  }
}
