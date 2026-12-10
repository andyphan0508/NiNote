//! Local AI: an OpenAI-compatible server (Ollama, LM Studio, llama.cpp server) on this computer or the LAN.
//! Plain http only (this build has no TLS), no redirects, and the host must be loopback or a private address,
//! so a note never leaves the machine or the local network.
use ninote_core::CoreError;
use serde_json::{Value, json};
use std::net::IpAddr;
use std::time::Duration;

type R<T> = Result<T, CoreError>;

fn bad(m: &str) -> CoreError {
    CoreError::InvalidInput(m.into())
}

/// `http://host[:port][/anything]` → `http://host[:port]`, if host is this computer or a private LAN address.
/// Names other than `localhost` are refused: DNS could point them anywhere.
pub fn local_base(url: &str) -> R<String> {
    let rest = url.trim().strip_prefix("http://").ok_or_else(|| bad("địa chỉ AI phải bắt đầu bằng http://"))?;
    let authority = rest.split('/').next().unwrap_or("");
    let host = match authority.strip_prefix('[') {
        Some(v6) => v6.split(']').next().unwrap_or(""),
        None => authority.rsplit_once(':').map_or(authority, |(h, _)| h),
    };
    let local = !authority.contains('@')
        && (host.eq_ignore_ascii_case("localhost")
            || host.parse::<IpAddr>().is_ok_and(|ip| match ip {
                IpAddr::V4(v) => v.is_loopback() || v.is_private() || v.is_link_local(),
                IpAddr::V6(v) => v.is_loopback() || (v.segments()[0] & 0xfe00) == 0xfc00, // fc00::/7 unique local
            }));
    if local {
        Ok(format!("http://{authority}"))
    } else {
        Err(bad("địa chỉ AI phải là máy này hoặc mạng nội bộ (127.0.0.1, 192.168.x.x, 10.x.x.x)"))
    }
}

fn agent(secs: u64) -> ureq::Agent {
    ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(secs)))
        .max_redirects(0)
        .build()
        .into()
}

/// network trouble reads "lỗi IO: …", not "dữ liệu không hợp lệ: …"
fn net(e: ureq::Error) -> CoreError {
    let m = match e {
        ureq::Error::StatusCode(404) => "máy chủ AI không có model này",
        ureq::Error::StatusCode(_) => "máy chủ AI báo lỗi",
        ureq::Error::Timeout(_) => "máy chủ AI phản hồi quá lâu",
        _ => "không kết nối được máy chủ AI; hãy mở Ollama hoặc LM Studio",
    };
    CoreError::Io(std::io::Error::other(m))
}

/// Model ids the server offers (`GET /v1/models`).
pub fn models(url: &str) -> R<Vec<String>> {
    let v: Value = agent(5).get(format!("{}/v1/models", local_base(url)?)).call().map_err(net)?.body_mut().read_json().map_err(net)?;
    Ok(v["data"].as_array().into_iter().flatten().filter_map(|m| m["id"].as_str().map(String::from)).collect())
}

/// One chat turn (`POST /v1/chat/completions`, not streamed). A reasoning model's leading <think>…</think> is dropped.
pub fn chat(url: &str, model: &str, system: &str, prompt: &str) -> R<String> {
    if model.trim().is_empty() {
        return Err(bad("chưa chọn model AI"));
    }
    let body = json!({
        "model": model,
        "stream": false,
        "messages": [{ "role": "system", "content": system }, { "role": "user", "content": prompt }],
    });
    let v: Value = agent(300)
        .post(format!("{}/v1/chat/completions", local_base(url)?))
        .header("content-type", "application/json")
        .send(body.to_string().as_bytes()) // with a content-length: some local servers refuse chunked bodies
        .map_err(net)?
        .body_mut()
        .read_json()
        .map_err(net)?;
    let text = v["choices"][0]["message"]["content"].as_str().ok_or_else(|| bad("máy chủ AI trả về dữ liệu lạ"))?;
    let text = text.trim_start().strip_prefix("<think>").and_then(|t| t.split_once("</think>")).map_or(text, |(_, after)| after);
    Ok(text.trim().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Read, Write};
    use std::net::TcpListener;

    #[test]
    fn only_this_computer_or_the_lan() {
        for ok in ["http://127.0.0.1:11434", "http://localhost:1234/v1", "http://192.168.1.20:8080", "http://10.0.0.5", "http://[::1]:11434"] {
            assert!(local_base(ok).is_ok(), "{ok}");
        }
        assert_eq!(local_base(" http://127.0.0.1:11434/v1/ ").unwrap(), "http://127.0.0.1:11434");
        for no in ["https://127.0.0.1", "http://api.example.com", "http://8.8.8.8", "http://evil@127.0.0.1", "http://127.0.0.1.nip.io", "ftp://localhost"] {
            assert!(local_base(no).is_err(), "{no}");
        }
    }

    /// a one-shot server: answers the first request with `reply` and hands back what it was sent
    fn serve(reply: &'static str) -> (String, std::thread::JoinHandle<String>) {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", l.local_addr().unwrap());
        let h = std::thread::spawn(move || {
            let (s, _) = l.accept().unwrap();
            let mut r = BufReader::new(s.try_clone().unwrap());
            let (mut head, mut len) = (String::new(), 0);
            loop {
                let mut line = String::new();
                r.read_line(&mut line).unwrap();
                if let Some(n) = line.to_ascii_lowercase().strip_prefix("content-length:") {
                    len = n.trim().parse().unwrap();
                }
                head += &line;
                if line == "\r\n" {
                    break;
                }
            }
            let mut body = vec![0; len];
            r.read_exact(&mut body).unwrap();
            write!(&s, "HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\n\r\n{reply}", reply.len()).unwrap();
            head + &String::from_utf8(body).unwrap()
        });
        (url, h)
    }

    #[test]
    fn chat_round_trip_drops_thinking() {
        let (url, h) = serve(r#"{"choices":[{"message":{"content":"<think>hmm</think>\n- Ý chính"}}]}"#);
        assert_eq!(chat(&url, "qwen", "sys", "note").unwrap(), "- Ý chính");
        let sent = h.join().unwrap();
        assert!(sent.starts_with("POST /v1/chat/completions"));
        assert!(sent.contains(r#""model":"qwen""#) && sent.contains(r#""stream":false"#));
    }

    #[test]
    fn lists_models() {
        let (url, h) = serve(r#"{"data":[{"id":"qwen2.5:3b"},{"id":"llama3.2"}]}"#);
        assert_eq!(models(&url).unwrap(), ["qwen2.5:3b", "llama3.2"]);
        assert!(h.join().unwrap().starts_with("GET /v1/models"));
        assert!(chat(&url, " ", "s", "p").is_err());
        // nothing listens there any more: a connection error, worded for the user
        assert_eq!(models(&url).unwrap_err().to_string(), "lỗi IO: không kết nối được máy chủ AI; hãy mở Ollama hoặc LM Studio");
    }
}
