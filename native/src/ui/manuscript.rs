//! Use the system's RichEdit only for manuscript pages. The extra
//! paragraph spacing is display-only and never added to the saved text.
use super::*;
use std::sync::OnceLock;
use windows_sys::Win32::System::LibraryLoader::{LoadLibraryExW, LOAD_LIBRARY_SEARCH_SYSTEM32};

pub(super) fn available() -> bool {
    static LOADED: OnceLock<bool> = OnceLock::new();
    *LOADED.get_or_init(|| unsafe {
        !LoadLibraryExW(
            wide("Msftedit.dll").as_ptr(),
            null_mut(),
            LOAD_LIBRARY_SEARCH_SYSTEM32,
        )
        .is_null()
    })
}

const EM_EXLIMITTEXT: u32 = WM_USER + 53;
const EM_SETEVENTMASK: u32 = WM_USER + 69;
const EM_SETPARAFORMAT: u32 = WM_USER + 71;
const EM_SETUNDOLIMIT: u32 = WM_USER + 82;
use windows_sys::Win32::UI::{
    Input::KeyboardAndMouse::{GetKeyState, VK_CONTROL, VK_INSERT, VK_SHIFT},
    Shell::{DefSubclassProc, SetWindowSubclass},
};
const EM_PASTESPECIAL: u32 = WM_USER + 64;
const CF_UNICODETEXT: usize = 13;
pub(super) const ES_NOOLEDRAGDROP: u32 = 8;

// RichEdit supports paragraph layout in rich mode. Accept only Unicode text
// from the clipboard so source formatting cannot override the reading style.
unsafe extern "system" fn editor_proc(
    hwnd: HWND,
    msg: u32,
    wp: usize,
    lp: isize,
    _id: usize,
    _data: usize,
) -> isize {
    let ctrl = msg == WM_KEYDOWN && GetKeyState(VK_CONTROL as i32) < 0;
    if msg == WM_PASTE
        || msg == WM_KEYDOWN
            && ((ctrl && wp == 86)
                || (wp == VK_INSERT as usize && GetKeyState(VK_SHIFT as i32) < 0))
    {
        return SendMessageW(hwnd, EM_PASTESPECIAL, CF_UNICODETEXT, 0);
    }
    if msg == WM_CHAR && wp == 22
        || msg == WM_KEYDOWN
            && ctrl
            && matches!(wp, 66 | 73 | 85 | 69 | 76 | 82 | 74 | 49 | 50 | 53)
    {
        return 0;
    }
    DefSubclassProc(hwnd, msg, wp, lp)
}
const ENM_CHANGE: isize = 1;
const PFM_SPACEAFTER: u32 = 0x80;
const PFM_LINESPACING: u32 = 0x100;

// PARAFORMAT2 in Richedit.h. Unused fields retain their default values.
#[repr(C)]
#[derive(Default)]
struct Paragraph {
    bytes: u32,
    mask: u32,
    indents_and_alignment: [i32; 5],
    tabs: [i32; 32],
    before: i32,
    after: i32,
    spacing: i32,
    style: i16,
    rule: u8,
    outline: u8,
    shading_and_borders: [u16; 8],
}
const _: () = assert!(std::mem::size_of::<Paragraph>() == 188);

// Text resembling an RTF signature must remain literal. WM_SETTEXT and
// EM_REPLACESEL auto-detect it, so stream explicitly as UTF-16 plain text.
const EM_STREAMIN: u32 = WM_USER + 73;
const SF_TEXT: usize = 1;
const SF_UNICODE: usize = 16;
#[repr(C, packed(4))]
struct EditStream {
    cookie: usize,
    error: u32,
    callback: unsafe extern "system" fn(usize, *mut u8, i32, *mut i32) -> u32,
}
unsafe extern "system" fn read_plain(
    cookie: usize,
    out: *mut u8,
    capacity: i32,
    used: *mut i32,
) -> u32 {
    // EM_STREAMIN invokes this callback synchronously on the owning thread.
    let input = &mut *(cookie as *mut &[u16]);
    let n = input.len().min(capacity.max(0) as usize / 2);
    if n != 0 {
        std::ptr::copy_nonoverlapping(input.as_ptr().cast::<u8>(), out, n * 2);
    }
    *used = (n * 2) as i32;
    *input = &input[n..];
    0
}

pub(super) unsafe fn setup(h: HWND, text: &str) {
    SetWindowSubclass(h, Some(editor_proc), 1, 0);
    let limit = text
        .encode_utf16()
        .count()
        .saturating_add(1)
        .max(16_000_000);
    SendMessageW(h, EM_EXLIMITTEXT, 0, limit as isize);
    SendMessageW(h, EM_SETUNDOLIMIT, 100, 0);
    let format = Paragraph {
        bytes: std::mem::size_of::<Paragraph>() as u32,
        mask: PFM_SPACEAFTER | PFM_LINESPACING,
        after: 44,
        rule: 5,
        spacing: 20,
        ..Default::default()
    };
    let readonly = GetWindowLongPtrW(h, GWL_STYLE) & ES_READONLY as isize != 0;
    if readonly {
        SendMessageW(h, EM_SETREADONLY, 0, 0);
    }
    let content: Vec<u16> = text.encode_utf16().collect();
    let mut input = content.as_slice();
    let mut stream = EditStream {
        cookie: &mut input as *mut &[u16] as usize,
        error: 0,
        callback: read_plain,
    };
    SendMessageW(
        h,
        EM_STREAMIN,
        SF_TEXT | SF_UNICODE,
        &mut stream as *mut _ as isize,
    );
    if readonly {
        SendMessageW(h, EM_SETREADONLY, 1, 0);
    }
    SendMessageW(h, EM_SETSEL, 0, -1);
    SendMessageW(h, EM_SETPARAFORMAT, 0, &format as *const _ as isize);
    SendMessageW(h, EM_SETSEL, 0, 0);
    SendMessageW(h, EM_SCROLLCARET, 0, 0);
    SendMessageW(h, EM_EMPTYUNDOBUFFER, 0, 0);
    SendMessageW(h, EM_SETEVENTMASK, 0, ENM_CHANGE);
}

#[test]
fn layout_keeps_manuscript_plain_and_complete() {
    assert!(available());
    let sample = format!(
        "{{\\rtf1 手稿}}\n{}尾声\n",
        "　　中文、🌟和空段。\n\n".repeat(3600)
    );
    unsafe {
        for mode in [0, ES_READONLY] {
            let h = CreateWindowExW(
                0,
                wide("RICHEDIT50W").as_ptr(),
                null(),
                WS_POPUP | ES_NOOLEDRAGDROP | (ES_MULTILINE | ES_AUTOVSCROLL | mode) as u32,
                0,
                0,
                800,
                500,
                null_mut(),
                null_mut(),
                GetModuleHandleW(null()),
                null(),
            );
            assert!(!h.is_null());
            setup(h, &sample);
            let saved = read(h);
            let flags = GetWindowLongPtrW(h, GWL_STYLE);
            DestroyWindow(h);
            assert_eq!(flags & ES_READONLY as isize, mode as isize);
            assert_eq!(saved.len(), sample.len());
            assert!(saved == sample);
        }
    }
}
