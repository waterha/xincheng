use super::*;
use std::io::{Read, Write};
use std::net::TcpListener;

#[test]
fn gates_and_export_are_consistent() {
    let mut b = book("星辰", "科幻");
    b["blurb"] = json!("简介不能混入正文");
    assert_eq!(flow(&b).0, 0);
    b["rules"] = json!("第一人称");
    b["world"] = json!("月球基地");
    b["background"] = json!("氧气短缺");
    b["cast"] = json!([{"title":"岚","summary":"科学家"}]);
    assert_eq!(flow(&b).0, 1);
    b["volumes"] = json!([{"id":"v","title":"出发","summary":"乘船","chapters":[chapter()]}]);
    assert_eq!(flow(&b).0, 2);
    b["volumes"][0]["chapters"][0]["title"] = json!("舱门");
    b["volumes"][0]["chapters"][0]["summary"] = json!("逃生");
    assert_eq!(flow(&b).0, 3);
    b["volumes"][0]["chapters"][0]["body"] = json!("推开舱门。");
    assert_eq!(flow(&b).0, 4);
    assert!(!manuscript(&b).contains("简介不能混入正文"));
    let copy = import(&json!({"format":"xincheng-2","book":b}).to_string()).unwrap();
    assert_eq!(copy["blurb"], b["blurb"]);
    assert_eq!(copy["volumes"], b["volumes"]);
    assert_ne!(copy["id"], b["id"]);
}
#[test]
fn native_store_migrates_once_and_keeps_its_own_revision() {
    let base = std::env::temp_dir().join(uid());
    let old = base.join("com.waterha.xincheng");
    fs::create_dir_all(&old).unwrap();
    let original = include_str!("../generated/examples.json");
    let raw = format!("{{\"revision\":\"old\",\"lib\":{original}}}");
    fs::write(old.join("library.json"), &raw).unwrap();
    let (db, lib) = Store::open_at(&base).unwrap();
    let mut app = App::new(db, lib);
    app.enter();
    app.root["lib"]["books"][0]["blurb"] = json!("简介不参加生成");
    app.root["lib"]["ai"]["global"]["bindings"]["draft"] = json!("scene");
    let path = app.cp() + "/body";
    app.ai_action(null_mut(), &["ai", "draft", &path, "章节正文"])
        .unwrap();
    let (system, prompt) = app.test_request();
    assert!(system.contains("场景化叙事"));
    assert!(prompt.contains(s(&app.c()["summary"])));
    assert!(!prompt.contains("简介不参加生成"));
    app.ai_action(
        null_mut(),
        &["ai", "blurb", &(app.bp() + "/blurb"), "作品简介"],
    )
    .unwrap();
    assert!(!app.test_request().1.contains("简介不参加生成"));
    app.overlay = "";
    app.stage = 2;
    app.vi = 0;
    app.ai_action(null_mut(), &["batch"]).unwrap();
    let a = &mut app.root["tmp"]["assistant"];
    let n = num(&a["start"]);
    a["end"] = json!(n);
    a["stop"] = json!(n);
    let (tx, rx) = std::sync::mpsc::channel();
    app.job = Some(rx);
    app.job_kind = "batch".into();
    tx.send(Ok(
        json!([{"number":n,"title":"新章","summary":"概要"}]).to_string()
    ))
    .unwrap();
    assert!(app.poll(null_mut()));
    assert_eq!(app.overlay, "batchlist");
    app.edit("/tmp/assistant/drafts/0/summary", "修改后的概要".into());
    assert_eq!(arr(&app.v()["chapters"]).len(), n - 1);
    app.ai_action(null_mut(), &["usebatch"]).unwrap();
    assert_eq!(app.c()["title"], "新章");
    assert_eq!(app.c()["summary"], "修改后的概要");
    assert!(app.flush());
    assert!(Store::open_at(&base).is_err());
    drop(app);
    let (db, lib) = Store::open_at(&base).unwrap();
    assert_eq!(lib["books"][0]["blurb"], "简介不参加生成");
    assert_eq!(fs::read_to_string(old.join("library.json")).unwrap(), raw);
    drop(db);
    for file in ["previous.json", "library.json", "writer.lock"] {
        fs::remove_file(base.join("com.waterha.xincheng.native").join(file)).unwrap()
    }
    fs::remove_file(old.join("library.json")).unwrap();
    fs::remove_dir(old).unwrap();
    fs::remove_dir(base.join("com.waterha.xincheng.native")).unwrap();
    fs::remove_dir(base).unwrap();
}

#[test]
fn four_protocols_over_loopback() {
    let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let reader = std::thread::spawn(move || {
        for (expected, auth, response) in [
            (
                "/v1/models",
                "authorization: bearer local-key",
                json!({"data":[{"id":"m"}]}),
            ),
            (
                "/v1/chat/completions",
                "authorization: bearer local-key",
                json!({"choices":[{"message":{"content":"答案"}}]}),
            ),
            (
                "/v1/responses",
                "authorization: bearer local-key",
                json!({"output_text":"答案"}),
            ),
            (
                "/v1/messages",
                "x-api-key: local-key",
                json!({"content":[{"type":"text","text":"答案"}]}),
            ),
            (
                "/v1beta/models/m:generateContent",
                "x-goog-api-key: local-key",
                json!({"candidates":[{"content":{"parts":[{"text":"答案"}]}}]}),
            ),
        ] {
            let (mut sock, _) = listener.accept().unwrap();
            sock.set_read_timeout(Some(std::time::Duration::from_secs(5)))
                .unwrap();
            let mut buf = vec![];
            let mut byte = [0u8; 1];
            while !buf.ends_with(b"\r\n\r\n") {
                sock.read_exact(&mut byte).unwrap();
                buf.push(byte[0]);
            }
            let headers = String::from_utf8(buf).unwrap();
            assert!(headers.contains(expected), "{headers}");
            assert!(headers.to_lowercase().contains(auth));
            let size = headers
                .to_lowercase()
                .lines()
                .find_map(|l| {
                    l.strip_prefix("content-length: ")
                        .and_then(|x| x.parse::<usize>().ok())
                })
                .unwrap_or(0);
            if size > 0 {
                let mut data = vec![0; size];
                sock.read_exact(&mut data).unwrap();
                let body = String::from_utf8(data).unwrap();
                assert!(body.contains("世界观") && body.contains("主角"));
                assert!(!body.contains("local-key"))
            }
            let body = response.to_string();
            write!(sock,"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",body.len(),body).unwrap();
        }
    });
    let mut p = json!({"model":"m","endpoint":base,"protocol":"chat"});
    assert!(net::models(&p, "local-key")
        .unwrap()
        .contains("\"id\":\"m\""));
    for kind in ["chat", "responses", "anthropic", "gemini"] {
        p["protocol"] = json!(kind);
        assert_eq!(
            net::generate(&p, "local-key", "世界观", "主角").unwrap(),
            "答案"
        )
    }
    reader.join().unwrap();
}
#[test]
fn reject_remote_http_and_embedded_key() {
    for addr in [
        "http://remote.invalid",
        "https://api.invalid?key=bad",
        "https://user:pwd@api.invalid",
    ] {
        assert!(net::address(&json!({"endpoint":addr}), false).is_err())
    }
}

#[test]
fn references_are_bounded_and_deduplicated() {
    let mut names = vec![];
    let result = settings::bundle(
        "[示例](./references/场景.md) references/场景.md",
        |name| {
            names.push(name.to_string());
            Ok("正文参考".into())
        },
    )
    .unwrap();
    assert!(result.ends_with("正文参考"));
    assert_eq!(names, vec!["references/场景.md"]);
    assert!(settings::bundle("references/../private.txt", |_| panic!()).is_err());
    assert!(settings::bundle("references/a.txt", |_| Ok("a".repeat(65536))).is_err());
}

#[test]
fn legacy_notes_are_preserved_and_broken_imports_rejected() {
    let mut b = book("旧书", "悬疑");
    b["volumes"] = json!([{"title":"上","summary":"追查","arcs":[{"title":"车站","summary":"相识","chapters":[chapter()]}]}]);
    let read = |b: &V| import(&json!({"format":"xincheng-1","book":b}).to_string());
    let copy = read(&b).unwrap();
    assert_eq!(copy["volumes"][0]["legacyNotes"], "车站：相识");
    assert_eq!(chapters(&copy).count(), 1);
    b["tags"]["roles"] = json!(false);
    assert!(read(&b).is_err());
    b["tags"]["roles"] = json!([]);
    b["volumes"][0]["arcs"][0]["chapters"] = json!([{}]);
    assert!(read(&b).is_err());
}
