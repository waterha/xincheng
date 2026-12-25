use super::*;
use std::cell::Cell;
use windows_sys::Win32::UI::{
    Input::KeyboardAndMouse::{TrackMouseEvent, TME_LEAVE, TRACKMOUSEEVENT},
    Shell::{DefSubclassProc, SetWindowSubclass},
};

pub(super) enum Shape {
    Plain,
    Round(i32, u32),
    Image(Art),
    Center,
    Symbol,
    Field(HWND),
}

#[derive(Clone, Copy)]
pub enum Art {
    Mark,
    Quill,
}

// The artwork is already indexed. Only the small color table needs to be
// copied for GDI alignment.
unsafe fn bitmap(dc: HDC, r: RECT, art: Art) {
    let bmp: &[u8] = match art {
        Art::Mark => include_bytes!("../../art/mark.bmp"),
        Art::Quill => include_bytes!("../../art/quill.bmp"),
    };
    let mut header = [0u32; 266];
    for (chunk, out) in bmp[14..1078].as_chunks::<4>().0.iter().zip(&mut header) {
        *out = u32::from_le_bytes(*chunk);
    }
    let (w, h) = (header[1] as i32, header[2] as i32);
    if header[0] != 40
        || w <= 0
        || h <= 0
        || header[3] != 0x80001
        || header[4] != 0
        || ((w as usize + 3) & !3) * h as usize > bmp.len() - 1078
    {
        return;
    }
    let saved = SaveDC(dc);
    let width = r.right - r.left;
    let height = r.bottom - r.top;
    SetStretchBltMode(dc, HALFTONE);
    SetBrushOrgEx(dc, 0, 0, null_mut());
    StretchDIBits(
        dc,
        r.left,
        r.top,
        width,
        height,
        0,
        0,
        w,
        h,
        bmp[1078..].as_ptr().cast(),
        header.as_ptr().cast(),
        DIB_RGB_COLORS,
        SRCCOPY,
    );
    RestoreDC(dc, saved);
}
pub(super) unsafe fn rounded(dc: HDC, r: RECT, bg: u32, border: u32, rad: i32) {
    let brush = CreateSolidBrush(rgb(bg));
    let pen = CreatePen(PS_SOLID, 1, rgb(border));
    let old = SelectObject(dc, brush);
    let op = SelectObject(dc, pen);
    RoundRect(
        dc,
        r.left,
        r.top,
        r.right,
        r.bottom,
        scale(rad * 2),
        scale(rad * 2),
    );
    SelectObject(dc, op);
    SelectObject(dc, old);
    DeleteObject(pen);
    DeleteObject(brush);
}

pub(super) unsafe fn paint(dc: HDC, p: &Paint) {
    match p.shape {
        Shape::Plain if p.size == 0 => fill(dc, &p.r, p.col),
        Shape::Round(radius, line) => rounded(dc, p.r, p.col, line, radius),
        Shape::Field(h) => rounded(
            dc,
            p.r,
            WHITE,
            if h == GetFocus() { GREEN } else { 0xd9e1e0 },
            7,
        ),
        Shape::Image(art) => bitmap(dc, p.r, art),
        Shape::Symbol => glyph(dc, p.r, &p.line, p.col, p.size),
        _ => draw(
            dc,
            p.r,
            &p.line,
            p.col,
            p.size,
            matches!(p.shape, Shape::Center),
        ),
    }
}
unsafe fn glyph(dc: HDC, r: RECT, line: &str, col: u32, size: i32) {
    let mut r = r;
    let old = SelectObject(dc, typeface(size, "Segoe MDL2 Assets"));
    SetBkMode(dc, TRANSPARENT as i32);
    SetTextColor(dc, rgb(col));
    DrawTextW(
        dc,
        wide(line).as_ptr(),
        -1,
        &mut r,
        DT_CENTER | DT_SINGLELINE | DT_VCENTER | DT_NOPREFIX,
    );
    SelectObject(dc, old);
}
fn inset(r: RECT, x: i32, y: i32, w: i32, h: i32) -> RECT {
    let mut q = rect(x, y, w, h);
    q.left += r.left;
    q.right += r.left;
    q.top += r.top;
    q.bottom += r.top;
    q
}
pub(super) unsafe fn list_row(d: &DRAWITEMSTRUCT, line: &str) {
    let dc = d.hDC;
    let r = d.rcItem;
    let selected = d.itemState & ODS_SELECTED != 0;
    let w = (r.right - r.left) * 96 / dpi();
    let h = (r.bottom - r.top) * 96 / dpi();
    let fg = if selected { GREEN } else { INK };
    if selected {
        rounded(dc, inset(r, 2, 2, w - 4, h - 4), PALE, PALE, 8);
        rounded(dc, inset(r, 2, h / 4, 3, h / 2), GREEN, GREEN, 2);
    }
    // Each bookshelf item is encoded as palette, stage, genre and title.
    if let Some(row) = line.strip_prefix("book\t") {
        let mut parts = row.splitn(4, '\t');
        let color = parts.next().and_then(|s| s.parse().ok()).unwrap_or(0);
        let stage = parts.next().unwrap_or("");
        let genre = parts.next().unwrap_or("");
        let title = parts.next().unwrap_or("");
        let tx = 68;
        let (base, stroke) = [
            (0xd2eae1, 0x137762),
            (0xe4ebfd, 0x496ab8),
            (0xfbeae1, 0xbc683f),
            (0xd5e9e8, 0x356e70),
            (0xeee6fb, 0x765285),
            (0xf6edda, 0x91632c),
        ][color % 6];
        rounded(dc, inset(r, 14, (h - 40) / 2, 40, 40), base, base, 10);
        glyph(
            dc,
            inset(r, 14, (h - 40) / 2, 40, 40),
            "\u{e8f1}",
            stroke,
            20,
        );
        draw(
            dc,
            inset(r, tx, h / 2 - 25, w - tx - 12, 25),
            title,
            fg,
            -16,
            false,
        );
        draw(
            dc,
            inset(r, tx, h / 2 + 3, w - tx - 71, 23),
            genre,
            MUTE,
            13,
            false,
        );
        let (bg, ink) = match stage {
            "完结" => (0xf5eedd, 0x8e642d),
            "规划" => (0xedeafb, 0x6352a5),
            "正文" => (0xd9eee6, 0x096757),
            _ => (0xe7eef7, 0x516788),
        };
        let tag = inset(r, w - 59, h / 2 + 4, 45, 21);
        rounded(dc, tag, bg, bg, 5);
        draw(dc, tag, stage, ink, 12, true);
    } else if let Some(name) = line.strip_prefix("  第 ") {
        glyph(dc, inset(r, 13, 0, 18, h), "\u{e82d}", GREEN, 16);
        draw(
            dc,
            inset(r, 40, 0, w - 48, h),
            &format!("第 {name}"),
            fg,
            -14,
            false,
        );
    } else if let Some(title) = line.trim_start().strip_prefix(['✓', '○', '●']) {
        let checked = line.trim_start().starts_with('✓');
        let empty = line.trim_start().starts_with('○');
        glyph(
            dc,
            inset(r, 33, 0, 16, h),
            if checked {
                "\u{e73e}"
            } else if empty {
                "\u{ecca}"
            } else {
                "\u{e70f}"
            },
            if empty { 0x9aa7ac } else { GREEN },
            14,
        );
        draw(
            dc,
            inset(r, 59, 0, w - 69, h),
            title.trim_start(),
            if empty && !selected { MUTE } else { fg },
            if selected { -14 } else { 14 },
            false,
        );
    } else {
        draw(
            dc,
            inset(r, 15, 0, w - 23, h),
            line.trim_start(),
            fg,
            if selected { -14 } else { 14 },
            false,
        )
    }
}

thread_local! {static HOT:Cell<HWND>=const{Cell::new(null_mut())};}
unsafe extern "system" fn button_proc(
    hwnd: HWND,
    msg: u32,
    wp: usize,
    lp: isize,
    _id: usize,
    _ref: usize,
) -> isize {
    match msg {
        WM_MOUSEMOVE if HOT.get() != hwnd => {
            let old = HOT.replace(hwnd);
            if !old.is_null() {
                InvalidateRect(old, null(), 0);
            }
            let mut watch = TRACKMOUSEEVENT {
                cbSize: std::mem::size_of::<TRACKMOUSEEVENT>() as u32,
                dwFlags: TME_LEAVE,
                hwndTrack: hwnd,
                ..Default::default()
            };
            TrackMouseEvent(&mut watch);
            InvalidateRect(hwnd, null(), 0);
        }
        WM_MOUSELEAVE | WM_NCDESTROY if HOT.get() == hwnd => {
            HOT.set(null_mut());
            InvalidateRect(hwnd, null(), 0);
        }
        WM_SETCURSOR => {
            SetCursor(LoadCursorW(null_mut(), IDC_HAND));
            return 1;
        }
        _ => {}
    }
    DefSubclassProc(hwnd, msg, wp, lp)
}

pub(super) unsafe fn setup_button(h: HWND, w: i32, height: i32) {
    SetWindowSubclass(h, Some(button_proc), 1, 0);
    let region = CreateRoundRectRgn(0, 0, scale(w) + 1, scale(height) + 1, scale(14), scale(14));
    if SetWindowRgn(h, region, 0) == 0 {
        DeleteObject(region);
    }
}

fn symbol(label: &str) -> Option<&'static str> {
    Some(match label {
        "我的书架" => "\u{e8f1}",
        "灵感笔记" => "\u{ea80}",
        "写作统计" => "\u{e9d2}",
        "回收站" => "\u{e74d}",
        "偏好设置" | "常规" => "\u{e713}",
        "API 设置" => "\u{e774}",
        "写作 Skill" => "\u{e70f}",
        "提示词模板" => "\u{e8a5}",
        "分工模型" => "\u{e8ab}",
        "导入备份" => "\u{e898}",
        "导出备份" => "\u{e74e}",
        "导出正文" => "\u{e896}",
        "移入回收站" | "永久删除" => "\u{e74d}",
        "专注写作" => "\u{e740}",
        "写作参考" => "\u{e82d}",
        "历史版本" => "\u{e81c}",
        "保存版本" => "\u{e74e}",
        "审稿" => "\u{e8a1}",
        "修稿" => "\u{e70f}",
        "AI 纪要" => "\u{e70b}",
        "编辑简介" => "\u{e70f}",
        "搜索" => "\u{e721}",
        "AI 写稿" => "\u{e735}",
        _ => return None,
    })
}
pub(super) unsafe fn button(d: &DRAWITEMSTRUCT) {
    let dc = d.hDC;
    let r = d.rcItem;
    let style = GetWindowLongPtrW(d.hwndItem, GWLP_USERDATA);
    let pressed = d.itemState & ODS_SELECTED != 0;
    let hot = HOT.get() == d.hwndItem && style != 4;
    let label = read(d.hwndItem);
    let (bg, fg, edge) = match style {
        1 => (
            if pressed {
                0x075247
            } else if hot {
                0x09826b
            } else {
                GREEN
            },
            WHITE,
            GREEN,
        ),
        2 => (
            if hot { 0xd2ece2 } else { PALE },
            GREEN,
            if hot { 0xb6dfd1 } else { PALE },
        ),
        3 => (if hot { 0xffece7 } else { WHITE }, RED, WHITE),
        4 => (0xf3f5f5, 0x889895, 0xf3f5f5),
        6 | 8 => (
            if hot { 0xeff7f4 } else { WHITE },
            if hot { GREEN } else { 0x465957 },
            if hot { 0xeff7f4 } else { WHITE },
        ),
        7 => (PALE, GREEN, PALE),
        9 => (WHITE, GREEN, if hot { GREEN } else { WHITE }),
        _ => (
            if hot { 0xf3faf7 } else { WHITE },
            if hot { GREEN } else { INK },
            if hot { 0x88bbae } else { 0xdce4e2 },
        ),
    };
    fill(dc, &r, if style == 4 { BG } else { WHITE });
    rounded(
        dc,
        r,
        if pressed && style != 1 { 0xd1e6df } else { bg },
        edge,
        7,
    );
    let (w, h) = (
        (r.right - r.left) * 96 / dpi(),
        (r.bottom - r.top) * 96 / dpi(),
    );
    let size = if matches!(style, 1 | 2 | 7) { -14 } else { 14 };
    if let Some((n, title)) = label
        .split_once("     ")
        .filter(|(n, _)| n.len() == 2 && n.starts_with('0'))
    {
        let area = inset(r, w / 2 - 38, (h - 22) / 2, 22, 22);
        let (badge, ink) = match style {
            1 => (WHITE, GREEN),
            4 => (0xe4e9e8, MUTE),
            _ => (PALE, GREEN),
        };
        rounded(dc, area, badge, badge, 11);
        if style == 4 {
            glyph(dc, area, "\u{e72e}", ink, 12)
        } else {
            draw(dc, area, &n[1..], ink, -13, true)
        }
        draw(
            dc,
            inset(r, w / 2 - 6, 0, 60, h),
            title,
            fg,
            if style == 1 { -15 } else { 15 },
            false,
        );
    } else if let Some(icon) = symbol(&label).filter(|_| {
        w >= label
            .chars()
            .map(|c| if c.is_ascii() { 8 } else { 14 })
            .sum::<i32>()
            + 34
    }) {
        let width = (label
            .chars()
            .map(|c| if c.is_ascii() { 8 } else { 14 })
            .sum::<i32>()
            + 24)
            .min(w - 6);
        let x = if style == 8 || style == 7 && w == 144 {
            16
        } else {
            (w - width) / 2
        };
        glyph(dc, inset(r, x, 0, 17, h), icon, fg, 16);
        draw(
            dc,
            inset(r, x + 24, 0, w - x - 25, h),
            &label,
            fg,
            size,
            false,
        )
    } else {
        draw(dc, r, &label, fg, size, true)
    }
    if d.itemState & ODS_FOCUS != 0 && d.itemState & ODS_NOFOCUSRECT == 0 {
        let mut inner = r;
        InflateRect(&mut inner, -4, -4);
        DrawFocusRect(dc, &inner);
    }
}
