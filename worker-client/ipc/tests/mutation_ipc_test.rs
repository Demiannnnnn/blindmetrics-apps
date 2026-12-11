//! Tests added by TASK-QA-01 (mutation testing) for the local IPC protocol (RF-AGENT-10-3,
//! RF-AGENT-10-5, SEC-18). Each one follows the protocol's documented behaviour and closes a gap
//! found by `cargo mutants`.

use agent_ipc::framing::{read_frame, write_frame, FramingError, MAX_FRAME_SIZE};
use agent_ipc::transport::{default_runtime_dir, get_runtime_dir_from_env, sanitize_username};
use agent_ipc::Response;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

// --- Framing: u32 big-endian length prefix + JSON, at most 1 MiB --------------------------------

#[test]
fn maximum_frame_size_is_one_mebibyte() {
    assert_eq!(MAX_FRAME_SIZE, 1_048_576);
}

#[tokio::test]
async fn write_frame_emits_big_endian_length_then_json() {
    let (mut client, mut server) = tokio::io::duplex(64);
    write_frame(&mut client, &"hola").await.expect("write");
    drop(client);
    let mut raw = Vec::new();
    server.read_to_end(&mut raw).await.expect("read");
    assert_eq!(raw, b"\x00\x00\x00\x06\"hola\"");
}

/// A JSON string value whose serialization is exactly `len` bytes (two quotes + payload).
fn json_string_of_len(len: usize) -> String {
    "a".repeat(len - 2)
}

#[tokio::test]
async fn frame_of_exactly_one_mebibyte_round_trips() {
    let value = json_string_of_len(MAX_FRAME_SIZE as usize);
    let (mut client, mut server) = tokio::io::duplex(1 << 16);
    let reader = tokio::spawn(async move {
        let got: Option<String> = read_frame(&mut server).await.expect("read");
        got
    });
    write_frame(&mut client, &value)
        .await
        .expect("1 MiB is allowed");
    assert_eq!(reader.await.expect("join").as_deref(), Some(value.as_str()));
}

#[tokio::test]
async fn frame_larger_than_one_mebibyte_is_not_written() {
    let value = json_string_of_len(MAX_FRAME_SIZE as usize + 1);
    let (mut client, _server) = tokio::io::duplex(64);
    let result = write_frame(&mut client, &value).await;
    assert!(matches!(
        result,
        Err(FramingError::FrameTooLarge(n)) if n == MAX_FRAME_SIZE + 1
    ));
}

#[tokio::test]
async fn read_frame_rejects_a_declared_length_over_the_limit() {
    for declared in [MAX_FRAME_SIZE + 1, u32::MAX] {
        let (mut client, mut server) = tokio::io::duplex(64);
        client
            .write_all(&declared.to_be_bytes())
            .await
            .expect("header");
        let result: Result<Option<String>, _> = read_frame(&mut server).await;
        assert!(
            matches!(result, Err(FramingError::FrameTooLarge(n)) if n == declared),
            "declared {declared}"
        );
    }
}

#[tokio::test]
async fn read_frame_accepts_a_header_that_arrives_byte_by_byte() {
    let (mut client, mut server) = tokio::io::duplex(64);
    let writer = tokio::spawn(async move {
        for byte in [0u8, 0, 0, 4] {
            client.write_all(&[byte]).await.expect("byte");
            client.flush().await.expect("flush");
            tokio::task::yield_now().await;
        }
        client.write_all(b"1234").await.expect("payload");
        client
    });
    let got: Option<u32> = read_frame(&mut server).await.expect("read");
    assert_eq!(got, Some(1234));
    drop(writer.await.expect("join"));
}

#[tokio::test]
async fn end_of_stream_before_or_inside_the_header() {
    let (client, mut server) = tokio::io::duplex(64);
    drop(client);
    let clean: Option<String> = read_frame(&mut server).await.expect("clean EOF");
    assert_eq!(clean, None);

    let (mut client, mut server) = tokio::io::duplex(64);
    client.write_all(&[0, 0]).await.expect("half header");
    drop(client);
    let result: Result<Option<String>, _> = read_frame(&mut server).await;
    assert!(matches!(result, Err(FramingError::UnexpectedEof)));
}

// --- Responses ---------------------------------------------------------------------------------

#[test]
fn response_error_is_the_only_failed_response() {
    let error = Response::Error {
        code: "BUSY".into(),
        message: "ocupado".into(),
        retry_after_secs: Some(3),
    };
    assert!(error.is_err());
    assert!(!error.is_ok());

    for ok in [Response::ConfirmSafetyCode, Response::Withdraw] {
        assert!(ok.is_ok(), "{ok:?}");
        assert!(!ok.is_err(), "{ok:?}");
    }
}

// --- Runtime directory and pipe names (RF-AGENT-10-3) -------------------------------------------

fn env<'a>(pairs: &'a [(&'a str, &'a str)]) -> impl Fn(&str) -> Option<String> + 'a {
    move |key| {
        pairs
            .iter()
            .find(|(k, _)| *k == key)
            .map(|(_, v)| (*v).to_string())
    }
}

#[test]
fn explicit_runtime_dir_wins_and_blank_values_are_ignored() {
    let dir = get_runtime_dir_from_env(env(&[("TELEMETRY_RUNTIME_DIR", "/srv/agent")]));
    assert_eq!(dir, std::path::PathBuf::from("/srv/agent"));

    let blank = get_runtime_dir_from_env(env(&[("TELEMETRY_RUNTIME_DIR", "  ")]));
    assert_ne!(blank, std::path::PathBuf::from("  "));
}

#[cfg(target_os = "linux")]
#[test]
fn linux_uses_xdg_runtime_dir_and_falls_back_to_tmp_per_user() {
    let xdg = get_runtime_dir_from_env(env(&[("XDG_RUNTIME_DIR", "/run/user/1000")]));
    assert_eq!(xdg, std::path::PathBuf::from("/run/user/1000"));

    let fallback = get_runtime_dir_from_env(env(&[("XDG_RUNTIME_DIR", " "), ("USER", "ana")]));
    assert_eq!(
        fallback,
        std::path::PathBuf::from("/tmp/telemetry-worker-ana")
    );

    let no_user = get_runtime_dir_from_env(env(&[]));
    assert_eq!(
        no_user,
        std::path::PathBuf::from("/tmp/telemetry-worker-default")
    );
}

#[test]
fn default_runtime_dir_is_an_absolute_path() {
    let dir = default_runtime_dir();
    assert!(dir.is_absolute(), "{dir:?}");
}

#[test]
fn usernames_keep_only_ascii_letters_digits_hyphen_and_underscore() {
    assert_eq!(sanitize_username("ana.pérez-01_x"), "ana_p_rez-01_x");
    assert_eq!(sanitize_username("Juan Soto"), "Juan_Soto");
    assert_eq!(sanitize_username(""), "user");
}

// --- Client handshake and subscription (RF-AGENT-10-5) -----------------------------------------

#[cfg(unix)]
mod client {
    use agent_ipc::client::IpcClient;
    use agent_ipc::framing::{read_frame, write_frame};
    use agent_ipc::transport::{bind_listener, SocketEndpoint};
    use agent_ipc::{ClientFrame, Event, IpcError, ServerFrame, PROTOCOL_VERSION};
    use futures::StreamExt;
    use interprocess::local_socket::traits::tokio::Listener as _;

    /// Starts a fake service that answers the Hello with `reply` and then sends `after`.
    async fn fake_service(
        dir: &std::path::Path,
        reply: ServerFrame,
        after: Vec<ServerFrame>,
    ) -> (SocketEndpoint, tokio::task::JoinHandle<()>) {
        let endpoint = SocketEndpoint::Path(dir.join("telemetry-worker").join("agent.sock"));
        let listener = bind_listener(&endpoint).await.expect("bind");
        let task = tokio::spawn(async move {
            let mut stream = listener.accept().await.expect("accept");
            let hello: Option<ClientFrame> = read_frame(&mut stream).await.expect("hello");
            assert!(matches!(hello, Some(ClientFrame::Hello { .. })));
            write_frame(&mut stream, &reply).await.expect("reply");
            if after.is_empty() {
                return;
            }
            let sub: Option<ClientFrame> = read_frame(&mut stream).await.expect("subscribe");
            assert!(matches!(sub, Some(ClientFrame::Subscribe)));
            for frame in after {
                write_frame(&mut stream, &frame).await.expect("frame");
            }
        });
        (endpoint, task)
    }

    fn rejected(code: &str) -> ServerFrame {
        ServerFrame::Rejected {
            code: code.into(),
            message: "no".into(),
        }
    }

    fn welcome() -> ServerFrame {
        ServerFrame::Welcome {
            service_version: "0.1.0".into(),
            protocol_version: PROTOCOL_VERSION,
        }
    }

    #[tokio::test]
    async fn connect_maps_each_rejection_code() {
        let temp = tempfile::tempdir().expect("tempdir");
        let (endpoint, task) =
            fake_service(temp.path(), rejected("PROTOCOL_MISMATCH"), vec![]).await;
        let result = IpcClient::connect_with_endpoint(&endpoint, "t").await;
        assert!(matches!(result, Err(IpcError::ProtocolMismatch(_))));
        task.await.expect("service");

        let temp = tempfile::tempdir().expect("tempdir");
        let (endpoint, task) = fake_service(temp.path(), rejected("BUSY"), vec![]).await;
        let result = IpcClient::connect_with_endpoint(&endpoint, "t").await;
        assert!(matches!(result, Err(IpcError::Rejected { code, .. }) if code == "BUSY"));
        task.await.expect("service");
    }

    #[tokio::test]
    async fn subscribe_maps_rejections() {
        let temp = tempfile::tempdir().expect("tempdir");
        let (endpoint, task) = fake_service(temp.path(), rejected("UNAUTHORIZED"), vec![]).await;
        let result = IpcClient::subscribe_endpoint(&endpoint, "t").await;
        assert!(matches!(result, Err(IpcError::Unauthorized(_))));
        task.await.expect("service");

        let temp = tempfile::tempdir().expect("tempdir");
        let (endpoint, task) = fake_service(temp.path(), rejected("BUSY"), vec![]).await;
        let result = IpcClient::subscribe_endpoint(&endpoint, "t").await;
        assert!(matches!(result, Err(IpcError::Rejected { code, .. }) if code == "BUSY"));
        task.await.expect("service");
    }

    #[tokio::test]
    async fn subscription_skips_frames_that_are_not_events() {
        let temp = tempfile::tempdir().expect("tempdir");
        let quit = Event::QuitRequested {
            nonce: "n-1".into(),
            expires_in_secs: 30,
        };
        let (endpoint, task) = fake_service(
            temp.path(),
            welcome(),
            vec![welcome(), ServerFrame::Event(quit.clone())],
        )
        .await;
        let mut events = IpcClient::subscribe_endpoint(&endpoint, "t")
            .await
            .expect("subscribed");
        assert_eq!(events.next().await, Some(quit));
        task.await.expect("service");
    }
}
