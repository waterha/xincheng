use std::{
    cell::RefCell,
    path::PathBuf,
    ptr::{null, null_mut},
};
use windows_sys::Win32::{
    Foundation::*,
    Graphics::Gdi::*,
    System::LibraryLoader::GetModuleHandleW,
    UI::{
        Controls::{Dialogs::*, *},
        HiDpi::GetDpiForSystem,
        Input::KeyboardAndMouse::{EnableWindow, GetFocus, SetFocus},
        WindowsAndMessaging::*,
    },
};

pub const ACTION: u32 = WM_APP + 1;
pub const EXIT: u32 = WM_APP + 2;
pub const LAYOUT: u32 = WM_APP + 3;
pub const EDITED: u32 = WM_APP + 4;
pub const INK: u32 = 0x213932;
pub const GREEN: u32 = 0x126e60;
pub const MUTE: u32 = 0x657c74;
pub const WHITE: u32 = 0xffffff;
pub const BG: u32 = 0xf3f6f4;
pub const PALE: u32 = 0xe2f1eb;
pub const EDGE: u32 = 0xdce6e0;
pub const RED: u32 = 0xad453a;
pub fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}
fn rgb(c: u32) -> u32 {
    (c & 255) << 16 | (c & 0xff00) | (c >> 16)
}
// Respect system text scaling, keeping the minimum workspace on screen.
fn dpi() -> i32 {
    static SCALE: std::sync::OnceLock<i32> = std::sync::OnceLock::new();
    *SCALE.get_or_init(|| unsafe {
        let mut work = RECT::default();
        SystemParametersInfoW(SPI_GETWORKAREA, 0, &mut work as *mut _ as _, 0);
        (GetDpiForSystem() as i32)
            .min((work.right - work.left - 24) * 96 / 944)
            .min((work.bottom - work.top - 58) * 96 / 642)
            .max(72)
    })
}
fn scale(n: i32) -> i32 {
    (n * dpi() + 48) / 96
}
fn rect(x: i32, y: i32, w: i32, h: i32) -> RECT {
    RECT {
        left: scale(x),
        top: scale(y),
        right: scale(x + w),
        bottom: scale(y + h),
    }
}
struct Paint {
    r: RECT,
    col: u32,
    size: i32,
    line: String,
}
thread_local! {
 static PAINT:RefCell<Vec<Paint>>=const{RefCell::new(Vec::new())};
 static FONTS:RefCell<Vec<(i32,HFONT)>>=const{RefCell::new(Vec::new())};
}
fn font(size: i32) -> HFONT {
    FONTS.with(|f| {
        let mut f = f.borrow_mut();
        if let Some((_, h)) = f.iter().find(|(n, _)| *n == size) {
            return *h;
        }
        let h = unsafe {
            CreateFontW(
                -scale(size.abs()),
                0,
                0,
                0,
                if size < 0 { 600 } else { 400 },
                0,
                0,
                0,
                1,
                0,
                0,
                5,
                0,
                wide("Microsoft YaHei UI").as_ptr(),
            )
        };
        f.push((size, h));
        h
    })
}
unsafe fn fill(dc: HDC, r: &RECT, c: u32) {
    let brush = CreateSolidBrush(rgb(c));
    FillRect(dc, r, brush);
    DeleteObject(brush);
}
unsafe fn draw(dc: HDC, mut r: RECT, line: &str, col: u32, size: i32, center: bool) {
    let old = SelectObject(dc, font(size));
    SetBkMode(dc, TRANSPARENT as i32);
    SetTextColor(dc, rgb(col));
    DrawTextW(
        dc,
        wide(line).as_ptr(),
        -1,
        &mut r,
        DT_SINGLELINE
            | DT_END_ELLIPSIS
            | DT_NOPREFIX
            | DT_VCENTER
            | if center { DT_CENTER } else { 0 },
    );
    SelectObject(dc, old);
}
fn read(h: HWND) -> String {
    unsafe {
        let mut buf = vec![0u16; GetWindowTextLengthW(h) as usize + 1];
        let n = GetWindowTextW(h, buf.as_mut_ptr(), buf.len() as i32);
        String::from_utf16_lossy(&buf[..n as usize]).replace("\r\n", "\n")
    }
}
unsafe extern "system" fn wnd(hwnd: HWND, msg: u32, wp: usize, lp: isize) -> isize {
    match msg {
        WM_GETMINMAXINFO if lp != 0 => {
            let info = &mut *(lp as *mut MINMAXINFO);
            info.ptMinTrackSize.x = scale(960);
            info.ptMinTrackSize.y = scale(681);
            0
        }
        WM_CLOSE => {
            PostMessageW(hwnd, EXIT, 0, 0);
            0
        }
        WM_DESTROY => {
            PostQuitMessage(0);
            0
        }
        WM_SIZE => {
            if wp != SIZE_MINIMIZED as usize {
                SetTimer(hwnd, 2, 80, None);
            }
            0
        }
        WM_TIMER if wp == 2 => {
            KillTimer(hwnd, 2);
            PostMessageW(hwnd, LAYOUT, 0, 0);
            0
        }
        WM_COMMAND => {
            let event = (wp >> 16) as u32;
            if event == EN_CHANGE {
                PostMessageW(hwnd, EDITED, 0, lp);
            } else if event == BN_CLICKED || event == CBN_SELCHANGE || event == LBN_DBLCLK {
                PostMessageW(hwnd, ACTION, wp, lp);
            }
            0
        }
        WM_ERASEBKGND => 1,
        WM_PAINT => {
            let mut ps = PAINTSTRUCT::default();
            let dc = BeginPaint(hwnd, &mut ps);
            fill(dc, &ps.rcPaint, BG);
            PAINT.with(|p| {
                for item in p.borrow().iter() {
                    if item.size == 0 {
                        fill(dc, &item.r, item.col)
                    } else {
                        draw(dc, item.r, &item.line, item.col, item.size, false)
                    }
                }
            });
            EndPaint(hwnd, &ps);
            0
        }
        WM_CTLCOLORSTATIC => {
            SetTextColor(wp as HDC, rgb(INK));
            SetBkColor(wp as HDC, rgb(WHITE));
            GetStockObject(WHITE_BRUSH) as isize
        }
        WM_MEASUREITEM if lp != 0 => {
            let m = &mut *(lp as *mut MEASUREITEMSTRUCT);
            if m.CtlType == ODT_LISTBOX {
                m.itemHeight = scale(35) as u32;
                return 1;
            }
            DefWindowProcW(hwnd, msg, wp, lp)
        }
        WM_DRAWITEM if lp != 0 => {
            let d = &*(lp as *const DRAWITEMSTRUCT);
            if d.CtlType == ODT_LISTBOX {
                let active = d.itemState & ODS_SELECTED != 0;
                fill(d.hDC, &d.rcItem, if active { PALE } else { WHITE });
                if d.itemID != u32::MAX {
                    let len = SendMessageW(d.hwndItem, LB_GETTEXTLEN, d.itemID as usize, 0);
                    if len >= 0 {
                        let mut buf = vec![0u16; len as usize + 1];
                        SendMessageW(
                            d.hwndItem,
                            LB_GETTEXT,
                            d.itemID as usize,
                            buf.as_mut_ptr() as isize,
                        );
                        let mut r = d.rcItem;
                        r.left += scale(6);
                        if active {
                            let mut bar = r;
                            bar.left = d.rcItem.left;
                            bar.right = bar.left + scale(3);
                            fill(d.hDC, &bar, GREEN)
                        }
                        let text = String::from_utf16_lossy(&buf[..len as usize]);
                        draw(
                            d.hDC,
                            r,
                            &text,
                            if active { GREEN } else { INK },
                            if active || text.starts_with("  第 ") {
                                -14
                            } else {
                                14
                            },
                            false,
                        );
                    }
                }
                return 1;
            }
            if d.CtlType != ODT_BUTTON {
                return DefWindowProcW(hwnd, msg, wp, lp);
            }
            let style = GetWindowLongPtrW(d.hwndItem, GWLP_USERDATA);
            let (bg, fg) = match style {
                1 => (GREEN, WHITE),
                2 => (PALE, GREEN),
                3 => (0xfff0eb, RED),
                4 => (BG, 0x96a6a0),
                5 => (0x264e46, WHITE),
                _ => (0xf0f5f2, INK),
            };
            let pressed = d.itemState & ODS_SELECTED != 0;
            let dc = d.hDC;
            let r = d.rcItem;
            let brush = CreateSolidBrush(rgb(if pressed { 0xc3ded4 } else { bg }));
            let pen = CreatePen(
                PS_SOLID,
                1,
                rgb(if pressed || style == 2 { 0x81b9a8 } else { bg }),
            );
            let old = SelectObject(dc, brush);
            let op = SelectObject(dc, pen);
            RoundRect(dc, r.left, r.top, r.right, r.bottom, scale(11), scale(11));
            SelectObject(dc, op);
            SelectObject(dc, old);
            DeleteObject(pen);
            DeleteObject(brush);
            draw(
                dc,
                r,
                &read(d.hwndItem),
                fg,
                if style == 1 || style == 2 { -14 } else { 14 },
                true,
            );
            if d.itemState & ODS_FOCUS != 0 {
                let mut inner = r;
                InflateRect(&mut inner, -3, -3);
                DrawFocusRect(dc, &inner);
            }
            1
        }
        _ => DefWindowProcW(hwnd, msg, wp, lp),
    }
}
pub fn window() -> HWND {
    unsafe {
        let name = wide("XinchengNative");
        let instance = GetModuleHandleW(null());
        let class = WNDCLASSW {
            lpfnWndProc: Some(wnd),
            hInstance: instance,
            hCursor: LoadCursorW(null_mut(), IDC_ARROW),
            hIcon: LoadIconW(instance, 32512usize as *const u16),
            lpszClassName: name.as_ptr(),
            ..Default::default()
        };
        RegisterClassW(&class);
        let mut work = RECT::default();
        SystemParametersInfoW(SPI_GETWORKAREA, 0, &mut work as *mut _ as _, 0);
        let w = scale(1280).min(work.right - work.left);
        let h = scale(856).min(work.bottom - work.top);
        CreateWindowExW(
            0,
            name.as_ptr(),
            wide("星程写作 · 原生版").as_ptr(),
            WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN,
            (work.right + work.left - w) / 2,
            (work.bottom + work.top - h) / 2,
            w,
            h,
            null_mut(),
            null_mut(),
            instance,
            null(),
        )
    }
}
pub fn alert(h: HWND, msg: &str) {
    unsafe {
        MessageBoxW(
            h,
            wide(msg).as_ptr(),
            wide("星程写作").as_ptr(),
            MB_OK | MB_ICONINFORMATION,
        );
    }
}
pub fn confirm(h: HWND, msg: &str) -> bool {
    unsafe {
        MessageBoxW(
            h,
            wide(msg).as_ptr(),
            wide("星程写作").as_ptr(),
            MB_YESNO | MB_DEFBUTTON2 | MB_ICONQUESTION,
        ) == IDYES
    }
}
pub fn file(h: HWND, save: bool, name: &str, ext: &str) -> Option<PathBuf> {
    let filename = name.replace(['\\', '/', ':', '*', '?', '"', '<', '>', '|'], "_");
    let mut buf = vec![0u16; 32768];
    for (i, ch) in filename.encode_utf16().take(240).enumerate() {
        buf[i] = ch
    }
    let filter = wide(&format!(
        "{} 文件\0*.{}\0所有文件\0*.*\0",
        ext.to_uppercase(),
        ext
    ));
    let suffix = wide(ext);
    let mut of = OPENFILENAMEW {
        lStructSize: std::mem::size_of::<OPENFILENAMEW>() as u32,
        hwndOwner: h,
        lpstrFile: buf.as_mut_ptr(),
        nMaxFile: buf.len() as u32,
        lpstrFilter: filter.as_ptr(),
        lpstrDefExt: suffix.as_ptr(),
        Flags: OFN_NOCHANGEDIR
            | OFN_EXPLORER
            | OFN_PATHMUSTEXIST
            | if save {
                OFN_OVERWRITEPROMPT
            } else {
                OFN_FILEMUSTEXIST
            },
        ..Default::default()
    };
    let ok = unsafe {
        if save {
            GetSaveFileNameW(&mut of)
        } else {
            GetOpenFileNameW(&mut of)
        }
    };
    if ok == 0 {
        return None;
    }
    Some(String::from_utf16_lossy(&buf[..buf.iter().position(|c| *c == 0)?]).into())
}
struct Control {
    h: HWND,
    cmd: String,
    initial: String,
    kind: u8,
}
pub struct Ui {
    pub hwnd: HWND,
    pub w: i32,
    pub h: i32,
    controls: Vec<Control>,
    scroll: i32,
    focus: String,
    pos: (u32, u32),
}
impl Ui {
    pub fn new(hwnd: HWND) -> Self {
        Self {
            hwnd,
            w: 0,
            h: 0,
            controls: vec![],
            scroll: 0,
            focus: String::new(),
            pos: (0, 0),
        }
    }
    pub fn begin(&mut self) {
        unsafe {
            let mut rc = RECT::default();
            GetClientRect(self.hwnd, &mut rc);
            let dpi = dpi();
            self.w = (rc.right * 96 / dpi).max(910);
            self.h = (rc.bottom * 96 / dpi).max(600);
            SendMessageW(self.hwnd, WM_SETREDRAW, 0, 0);
            PAINT.with(|p| p.borrow_mut().clear());
            self.focus.clear();
            for c in self.controls.drain(..) {
                if c.kind == 1 && GetFocus() == c.h {
                    self.focus = c.cmd;
                    self.scroll = SendMessageW(c.h, EM_GETFIRSTVISIBLELINE, 0, 0) as i32;
                    SendMessageW(
                        c.h,
                        EM_GETSEL,
                        &mut self.pos.0 as *mut _ as usize,
                        &mut self.pos.1 as *mut _ as isize,
                    );
                }
                DestroyWindow(c.h);
            }
        }
    }
    pub fn end(&self) {
        unsafe {
            SendMessageW(self.hwnd, WM_SETREDRAW, 1, 0);
            RedrawWindow(
                self.hwnd,
                null(),
                null_mut(),
                RDW_INVALIDATE | RDW_ALLCHILDREN | RDW_UPDATENOW,
            );
            if let Some(c) = self
                .controls
                .iter()
                .find(|c| c.kind == 1 && c.cmd == self.focus)
            {
                SetFocus(c.h);
                SendMessageW(c.h, EM_SETSEL, self.pos.0 as usize, self.pos.1 as isize);
                SendMessageW(c.h, EM_LINESCROLL, 0, self.scroll as isize);
            }
        }
    }
    pub fn box_(&self, x: i32, y: i32, w: i32, h: i32, col: u32) {
        PAINT.with(|p| {
            p.borrow_mut().push(Paint {
                r: rect(x, y, w, h),
                col,
                size: 0,
                line: String::new(),
            })
        })
    }
    pub fn txt(&self, line: &str, x: i32, y: i32, w: i32, size: i32, col: u32) {
        PAINT.with(|p| {
            p.borrow_mut().push(Paint {
                r: rect(x, y, w, size.abs() + 12),
                col,
                size,
                line: line.into(),
            })
        })
    }
    fn make(
        &mut self,
        kind: u8,
        cmd: &str,
        class: &str,
        line: &str,
        x: i32,
        y: i32,
        w: i32,
        h: i32,
        style: u32,
        size: i32,
    ) -> HWND {
        unsafe {
            let r = rect(x, y, w.max(10), h.max(10));
            let id = self.controls.len() + 100;
            let ctrl = CreateWindowExW(
                0,
                wide(class).as_ptr(),
                wide(&line.replace('\n', "\r\n")).as_ptr(),
                WS_CHILD | WS_VISIBLE | WS_TABSTOP | style,
                r.left,
                r.top,
                r.right - r.left,
                r.bottom - r.top,
                self.hwnd,
                id as HMENU,
                GetModuleHandleW(null()),
                null(),
            );
            SendMessageW(ctrl, WM_SETFONT, font(size) as usize, 0);
            self.controls.push(Control {
                h: ctrl,
                cmd: cmd.into(),
                initial: if kind == 1 {
                    line.into()
                } else {
                    String::new()
                },
                kind,
            });
            ctrl
        }
    }
    pub fn btn(&mut self, cmd: &str, label: &str, x: i32, y: i32, w: i32, style: i32) {
        let h = self.make(
            0,
            cmd,
            "BUTTON",
            label,
            x,
            y,
            w,
            34,
            BS_OWNERDRAW as u32,
            14,
        );
        unsafe {
            SetWindowLongPtrW(h, GWLP_USERDATA, style as isize);
            if style == 4 {
                EnableWindow(h, 0);
            }
        }
    }
    pub fn edit(&mut self, cmd: &str, val: &str, x: i32, y: i32, w: i32, h: i32, size: i32) {
        let multi = h > 40;
        self.box_(x - 1, y - 1, w + 2, h + 2, EDGE);
        let flags = if multi {
            WS_VSCROLL | (ES_MULTILINE | ES_WANTRETURN | ES_AUTOVSCROLL) as u32
        } else {
            ES_AUTOHSCROLL as u32
        };
        let flags = flags
            | if cmd.starts_with('!') {
                ES_READONLY as u32
            } else {
                0
            }
            | if cmd.starts_with("/keys/") {
                ES_PASSWORD as u32
            } else {
                0
            };
        let pad = if multi { 7 } else { 5 };
        self.box_(x, y, w, h, WHITE);
        let ctrl = self.make(
            1,
            cmd,
            "EDIT",
            val,
            x + 6,
            y + pad,
            w - 12,
            h - 2 * pad,
            flags,
            size,
        );
        unsafe {
            SendMessageW(
                ctrl,
                EM_SETLIMITTEXT,
                if multi { 16_000_000 } else { 4096 },
                0,
            );
        }
    }
    pub fn select(
        &mut self,
        cmd: &str,
        rows: &[String],
        idx: usize,
        x: i32,
        y: i32,
        w: i32,
        height: i32,
    ) {
        let list = height > 40;
        let ctrl = if list {
            self.box_(x - 1, y - 1, w + 2, height + 2, EDGE);
            self.make(
                2,
                cmd,
                "LISTBOX",
                "",
                x,
                y,
                w,
                height,
                WS_VSCROLL
                    | (LBS_NOTIFY | LBS_NOINTEGRALHEIGHT | LBS_OWNERDRAWFIXED | LBS_HASSTRINGS)
                        as u32,
                15,
            )
        } else {
            self.make(
                3,
                cmd,
                "COMBOBOX",
                "",
                x,
                y,
                w,
                350,
                (CBS_DROPDOWNLIST | CBS_HASSTRINGS) as u32 | WS_VSCROLL,
                15,
            )
        };
        unsafe {
            for row in rows {
                SendMessageW(
                    ctrl,
                    if list { LB_ADDSTRING } else { CB_ADDSTRING },
                    0,
                    wide(row).as_ptr() as isize,
                );
            }
            if list {
                SendMessageW(ctrl, LB_SETITEMHEIGHT, 0, scale(34) as isize);
            } else {
                SendMessageW(ctrl, CB_SETITEMHEIGHT, usize::MAX, scale(28) as isize);
            }
            SendMessageW(ctrl, if list { LB_SETCURSEL } else { CB_SETCURSEL }, idx, 0);
            if list && idx > 4 && idx < rows.len() {
                SendMessageW(ctrl, LB_SETTOPINDEX, idx.saturating_sub(4), 0);
            }
        }
    }
    pub fn changed(&mut self) -> Vec<(String, String)> {
        let mut edits = vec![];
        for c in &mut self.controls {
            if c.kind != 1 || c.cmd.starts_with('!') {
                continue;
            }
            let val = read(c.h);
            if val != c.initial {
                c.initial = val.clone();
                edits.push((c.cmd.clone(), val));
            }
        }
        edits
    }
    pub fn update_row(&self, cmd: &str, index: usize, title: &str) {
        unsafe {
            let Some(ctrl) = self.controls.iter().find(|c| c.kind == 2 && c.cmd == cmd) else {
                return;
            };
            let top = SendMessageW(ctrl.h, LB_GETTOPINDEX, 0, 0);
            let selected = SendMessageW(ctrl.h, LB_GETCURSEL, 0, 0);
            SendMessageW(ctrl.h, WM_SETREDRAW, 0, 0);
            SendMessageW(ctrl.h, LB_DELETESTRING, index, 0);
            SendMessageW(
                ctrl.h,
                LB_INSERTSTRING,
                index,
                wide(title).as_ptr() as isize,
            );
            SendMessageW(ctrl.h, LB_SETCURSEL, selected as usize, 0);
            SendMessageW(ctrl.h, LB_SETTOPINDEX, top as usize, 0);
            SendMessageW(ctrl.h, WM_SETREDRAW, 1, 0);
            InvalidateRect(ctrl.h, null(), 0);
        }
    }
    pub fn reset_password(&mut self) {
        for ctrl in &mut self.controls {
            if ctrl.cmd.starts_with("/keys/") {
                ctrl.initial.clear();
                unsafe {
                    SetWindowTextW(ctrl.h, wide("").as_ptr());
                }
            }
        }
    }
    pub fn lock_edits(&self) {
        unsafe {
            for ctrl in &self.controls {
                if ctrl.kind == 1 {
                    SendMessageW(ctrl.h, EM_SETREADONLY, 1, 0);
                }
            }
        }
    }
    pub fn enable_results(&self, enable: bool) {
        unsafe {
            for ctrl in &self.controls {
                if matches!(
                    ctrl.cmd.as_str(),
                    "replace" | "append" | "revise" | "usebatch" | "batchlist"
                ) {
                    let mode = if !enable {
                        4
                    } else if matches!(ctrl.cmd.as_str(), "append" | "batchlist") {
                        2
                    } else {
                        1
                    };
                    SetWindowLongPtrW(ctrl.h, GWLP_USERDATA, mode);
                    EnableWindow(ctrl.h, enable as i32);
                    InvalidateRect(ctrl.h, null(), 0);
                }
            }
        }
    }
    pub fn refresh_status(
        &self,
        status: &str,
        stage: usize,
        limit: usize,
        hint: &str,
        words: usize,
        checked: bool,
    ) {
        PAINT.with(|p| {
            for item in p.borrow_mut().iter_mut() {
                if item.size == 0 {
                    continue;
                }
                if item.r.top == scale(self.h - 30) && item.r.left == scale(22) {
                    item.line = status.into()
                }
                if item.r.top == scale(self.h - 79) {
                    item.line = hint.into()
                }
                if item.line.starts_with("本章 ") && item.line.ends_with(" 字") {
                    item.line = format!("本章 {words} 字")
                }
            }
        });
        unsafe {
            for ctrl in &self.controls {
                if ctrl.cmd == "pass" && !checked && GetWindowLongPtrW(ctrl.h, GWLP_USERDATA) != 0 {
                    SetWindowLongPtrW(ctrl.h, GWLP_USERDATA, 0);
                    SetWindowTextW(ctrl.h, wide("标记校对").as_ptr());
                    InvalidateRect(ctrl.h, null(), 0);
                }
                if let Some(step) = ctrl
                    .cmd
                    .strip_prefix("stage|")
                    .and_then(|s| s.parse::<usize>().ok())
                {
                    let mode = if step > limit {
                        4
                    } else if step == stage || read(ctrl.h).starts_with("下一步") {
                        1
                    } else {
                        0
                    };
                    if GetWindowLongPtrW(ctrl.h, GWLP_USERDATA) != mode {
                        SetWindowLongPtrW(ctrl.h, GWLP_USERDATA, mode);
                        EnableWindow(ctrl.h, (mode != 4) as i32);
                        InvalidateRect(ctrl.h, null(), 0);
                    }
                }
            }
            InvalidateRect(self.hwnd, null(), 0);
        }
    }
    pub fn select_all(&self) -> bool {
        unsafe {
            let h = GetFocus();
            if self.controls.iter().any(|c| c.h == h && c.kind == 1) {
                SendMessageW(h, EM_SETSEL, 0, -1);
                true
            } else {
                false
            }
        }
    }
    pub fn event(&self, wp: usize, lp: isize) -> Option<(String, usize)> {
        let id = (wp & 0xffff).checked_sub(100)?;
        let c = self.controls.get(id)?;
        if c.h as isize != lp {
            return None;
        }
        let index = if c.kind == 2 || c.kind == 3 {
            unsafe {
                SendMessageW(
                    c.h,
                    if c.kind == 2 {
                        LB_GETCURSEL
                    } else {
                        CB_GETCURSEL
                    },
                    0,
                    0,
                )
            }
        } else {
            0
        };
        if index < 0 {
            return None;
        }
        if c.kind == 2 && (wp >> 16) as u32 == LBN_DBLCLK && c.cmd == "shelf" {
            return Some(("open".into(), index as usize));
        }
        if c.kind == 2 && (wp >> 16) as u32 != LBN_SELCHANGE
            || c.kind == 3 && (wp >> 16) as u32 != CBN_SELCHANGE
            || c.kind == 1
        {
            return None;
        }
        Some((c.cmd.clone(), index as usize))
    }
}
