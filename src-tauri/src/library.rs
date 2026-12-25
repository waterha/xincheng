use serde::{Deserialize, Serialize};
use serde_json::{value::RawValue, Map, Value};
use std::{
    collections::HashMap,
    fs::{self, File},
    io::{self, BufWriter, ErrorKind, Write},
    path::Path,
};

// Borrow the two large fields directly from the JSON buffers. Only the shelf
// needs to decode the text, one chapter at a time. Preserve other fields,
// including legacy volumes with arcs, for the existing client-side migration.
type Fields = Map<String, Value>;

#[derive(Deserialize, Serialize)]
struct Stored<'a> {
    revision: String,
    #[serde(borrow)]
    lib: Library<'a>,
}

#[derive(Deserialize, Serialize)]
struct Library<'a> {
    #[serde(borrow)]
    books: Vec<Book<'a>>,
    #[serde(flatten)]
    rest: Fields,
}

#[derive(Deserialize, Serialize)]
struct Book<'a> {
    id: String,
    #[serde(borrow)]
    volumes: Vec<Volume<'a>>,
    #[serde(flatten)]
    rest: Fields,
}

#[derive(Deserialize, Serialize)]
struct Volume<'a> {
    #[serde(borrow, skip_serializing_if = "Option::is_none")]
    chapters: Option<Vec<Chapter<'a>>>,
    #[serde(flatten)]
    rest: Fields,
}

#[derive(Deserialize, Serialize)]
struct Chapter<'a> {
    id: String,
    #[serde(borrow, skip_serializing_if = "Option::is_none")]
    body: Option<&'a RawValue>,
    #[serde(borrow, skip_serializing_if = "Option::is_none")]
    versions: Option<&'a RawValue>,
    #[serde(default, skip_serializing)]
    reuse: bool,
    #[serde(
        rename = "savedChars",
        skip_deserializing,
        skip_serializing_if = "Option::is_none"
    )]
    saved_chars: Option<usize>,
    #[serde(flatten)]
    rest: Fields,
}

fn invalid() -> io::Error {
    io::Error::new(ErrorKind::InvalidData, "书库格式有误或缺少章节内容")
}

fn read_saved(dir: &Path) -> io::Result<Option<Vec<u8>>> {
    match fs::read(dir.join("library.json")) {
        Ok(data) => Ok(Some(data)),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e),
    }
}

fn parse(data: &[u8]) -> io::Result<Stored<'_>> {
    let stored: Stored = serde_json::from_slice(data)?;
    if stored.revision.is_empty() {
        return Err(invalid());
    }
    Ok(stored)
}

fn chapters<'b, 'a>(book: &'b mut Book<'a>) -> impl Iterator<Item = &'b mut Chapter<'a>> {
    book.volumes
        .iter_mut()
        .filter_map(|v| v.chapters.as_mut())
        .flatten()
}

// Match the editor's JS replace(/\s/g, "").length, including surrogate pairs.
fn chars(text: &str) -> usize {
    text.chars()
        .filter(|&c| c != '\u{feff}' && (!c.is_whitespace() || c == '\u{85}'))
        .map(char::len_utf16)
        .sum()
}

pub fn shelf(dir: &Path) -> io::Result<Vec<u8>> {
    let Some(data) = read_saved(dir)? else {
        return Ok(b"null".to_vec());
    };
    let mut stored = parse(&data)?;
    for book in &mut stored.lib.books {
        for chapter in chapters(book) {
            let body: String =
                serde_json::from_str(chapter.body.take().ok_or_else(invalid)?.get())?;
            chapter.saved_chars = Some(chars(&body));
            chapter.versions = None;
        }
    }
    Ok(serde_json::to_vec(&stored)?)
}

pub fn manuscript(dir: &Path, revision: &str, id: &str) -> io::Result<Vec<u8>> {
    let data = read_saved(dir)?.ok_or_else(invalid)?;
    let mut stored = parse(&data)?;
    if revision != stored.revision {
        return Err(io::Error::other("conflict"));
    }
    let book = stored
        .lib
        .books
        .iter_mut()
        .find(|b| b.id == id)
        .ok_or_else(invalid)?;
    let mut result = Vec::new();
    for chapter in chapters(book) {
        result.push((
            &chapter.id,
            chapter.body.ok_or_else(invalid)?,
            chapter.versions,
        ));
    }
    Ok(serde_json::to_vec(&result)?)
}

pub fn commit(dir: &Path, previous: &str, data: &str) -> io::Result<bool> {
    fs::create_dir_all(dir)?;
    write(dir, previous, data, false)
}

pub fn commit_project(dir: &Path, previous: &str, data: &str) -> io::Result<bool> {
    write(dir, previous, data, true)
}

fn write(dir: &Path, previous: &str, data: &str, project: bool) -> io::Result<bool> {
    let guard = File::options()
        .create(true)
        .truncate(false)
        .write(true)
        .open(dir.join("library.lock"))?;
    guard.lock()?;
    let current = read_saved(dir)?;
    let mut saved = current.as_deref().map(parse).transpose()?;
    if saved.as_ref().map_or("", |s| &s.revision) != previous {
        return Ok(false);
    }

    // Key by book and chapter, never by position. Moving a chapter must carry
    // its manuscript and snapshots with it. Missing references fail closed.
    let mut next = parse(data.as_bytes())?;
    if project
        && (next.lib.books.len() != 1
            || saved.as_ref().is_some_and(|s| {
                s.lib.books.len() != 1 || s.lib.books[0].id != next.lib.books[0].id
            }))
    {
        return Err(invalid());
    }
    let mut index = HashMap::new();
    if let Some(stored) = &mut saved {
        for book in &mut stored.lib.books {
            let mut entries = HashMap::new();
            let id = book.id.clone();
            for chapter in chapters(book) {
                if entries
                    .insert(chapter.id.as_str(), (chapter.body, chapter.versions))
                    .is_some()
                {
                    return Err(invalid());
                }
            }
            if index.insert(id, entries).is_some() {
                return Err(invalid());
            }
        }
    }
    let empty_versions: &RawValue = serde_json::from_str("[]")?;
    for book in &mut next.lib.books {
        let mut entries = index.remove(&book.id).unwrap_or_default();
        for chapter in chapters(book) {
            if chapter.reuse {
                if chapter.body.is_some() || chapter.versions.is_some() {
                    return Err(invalid());
                }
                (chapter.body, chapter.versions) =
                    entries.remove(chapter.id.as_str()).ok_or_else(invalid)?;
                chapter.versions.get_or_insert(empty_versions);
            }
            if !chapter.body.is_some_and(|s| s.get().starts_with('"'))
                || !chapter.versions.is_some_and(|v| v.get().starts_with('['))
            {
                return Err(invalid());
            }
        }
    }
    let temp = dir.join(format!(
        "library-{}-{}.tmp",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos()
    ));
    let file = File::create_new(&temp)?;
    let result = (|| {
        let mut file = BufWriter::new(file);
        serde_json::to_writer(&mut file, &next)?;
        file.flush()?;
        file.get_ref().sync_all()?;
        drop(file);
        fs::rename(&temp, dir.join("library.json"))?;
        Ok(true)
    })();
    if result.is_err() {
        let _ = fs::remove_file(temp);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn sample() -> Value {
        json!({"revision":"a", "lib":{
            "notes":[{"body":"笔记"}],
            "books":[
                {"id":"one","title":"初稿","volumes":[{"chapters":[
                    {"id":"1","body":"　甲\n乙 😀\u{feff}","versions":[{"date":1,"body":"上一稿"}]},
                    {"id":"2","body":"\t","versions":[]}
                ]}]},
                {"id":"two","volumes":[{"chapters":[{"id":"1","body":"另一本","versions":[]}]}]}
            ]
        }})
    }

    #[test]
    fn shelf_and_edits_preserve_text_across_reordering_and_conflicts() {
        let dir = std::env::temp_dir().join(format!(
            "xincheng-{}-{:?}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let original = sample();
        let read = || serde_json::from_slice::<Value>(&read_saved(&dir).unwrap().unwrap()).unwrap();
        assert_eq!(shelf(&dir).unwrap(), b"null");
        assert!(commit(&dir, "", &original.to_string()).unwrap());
        assert!(!commit(&dir, "", &original.to_string()).unwrap());
        assert!(commit(&dir, "a", "{}").is_err());
        let list: Value = serde_json::from_slice(&shelf(&dir).unwrap()).unwrap();
        let first = &list["lib"]["books"][0]["volumes"][0]["chapters"];
        assert_eq!(first[0], json!({"id":"1","savedChars":4}));
        assert_eq!(first[1]["savedChars"], 0);
        assert_eq!(list["lib"]["notes"][0]["body"], "笔记");
        assert!(manuscript(&dir, "b", "one").is_err());
        let text: Value = serde_json::from_slice(&manuscript(&dir, "a", "two").unwrap()).unwrap();
        assert_eq!(text, json!([["1", "另一本", []]]));
        let mut patch = original.clone();
        patch["revision"] = json!("b");
        patch["lib"]["books"][1]["volumes"][0]["chapters"][0] = json!({"id":"1","reuse":true});
        patch["lib"]["books"][0]["volumes"][0]["chapters"] = json!([
            {"id":"2","body":"改稿","versions":[]},
            {"id":"missing","reuse":true}
        ]);
        assert!(commit(&dir, "a", &patch.to_string()).is_err());
        assert_eq!(read(), original);
        patch["lib"]["books"][0]["volumes"][0]["chapters"][1]["id"] = json!("1");
        assert!(commit(&dir, "a", &patch.to_string()).unwrap());
        let result = read();
        let books = &result["lib"]["books"];
        assert_eq!(books[1], original["lib"]["books"][1]);
        assert_eq!(
            books[0]["volumes"][0]["chapters"][1],
            original["lib"]["books"][0]["volumes"][0]["chapters"][0]
        );
        assert_eq!(books[0]["volumes"][0]["chapters"][0]["body"], "改稿");
        assert!(!commit(&dir, "a", &original.to_string()).unwrap());
        assert_eq!(read(), result);
        fs::remove_file(dir.join("library.lock")).unwrap();
        fs::remove_file(dir.join("library.json")).unwrap();
        fs::remove_dir(dir).unwrap();
    }
}
