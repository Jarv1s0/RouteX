use crate::desktop::config_store::read_app_config_store;
use crate::desktop::constants::ProxyClientMode;
use crate::desktop::foundation::{external_http_client, proxy_http_client};
use crate::desktop::models::{CoreState, GistInfo};
use crate::desktop::profiles::current_runtime_value;
use crate::desktop::service::config::read_mixed_port;
use super::*;

pub(crate) fn github_client(app: &tauri::AppHandle) -> Result<Client, String> {
    let mixed_port = read_mixed_port(app)?;

    if mixed_port != 0 {
        proxy_http_client(
            &format!("http://127.0.0.1:{mixed_port}"),
            ProxyClientMode::All,
        )
    } else {
        Ok(external_http_client()?.clone())
    }
}

pub(crate) fn get_github_token(app: &tauri::AppHandle) -> Result<Option<String>, String> {
    Ok(read_app_config_store(app)?
        .get("githubToken")
        .and_then(Value::as_str)
        .map(str::to_string)
        .filter(|token| !token.trim().is_empty()))
}

pub(crate) fn list_gists(app: &tauri::AppHandle, token: &str) -> Result<Vec<GistInfo>, String> {
    let client = github_client(app)?;
    client
        .get("https://api.github.com/gists")
        .timeout(Duration::from_secs(30))
        .header(reqwest::header::ACCEPT, "application/vnd.github+json")
        .header(reqwest::header::AUTHORIZATION, format!("Bearer {token}"))
        .header("X-GitHub-Api-Version", "2022-11-28")
        .header(reqwest::header::USER_AGENT, "RouteX-Tauri/1.0")
        .send()
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .json::<Vec<GistInfo>>()
        .map_err(|e| e.to_string())
}

fn upsert_gist_with_client(
    client: &Client,
    api_base: &str,
    token: &str,
    gist_id: Option<&str>,
    content: &str,
) -> Result<GistInfo, String> {
    let payload = json!({
        "description": "Auto Synced RouteX Runtime Config",
        "public": false,
        "files": {
            "routex.yaml": {
                "content": content
            }
        }
    });

    let base = api_base.trim_end_matches('/');
    let request = if let Some(id) = gist_id {
        client.patch(format!("{base}/gists/{id}"))
    } else {
        client.post(format!("{base}/gists"))
    };

    request
        .timeout(Duration::from_secs(30))
        .header(reqwest::header::ACCEPT, "application/vnd.github+json")
        .header(reqwest::header::AUTHORIZATION, format!("Bearer {token}"))
        .header("X-GitHub-Api-Version", "2022-11-28")
        .header(reqwest::header::USER_AGENT, "RouteX-Tauri/1.0")
        .json(&payload)
        .send()
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .json::<GistInfo>()
        .map_err(|e| e.to_string())
}

pub(crate) fn upsert_runtime_gist(
    app: &tauri::AppHandle,
    token: &str,
    gist_id: Option<&str>,
) -> Result<GistInfo, String> {
    let client = github_client(app)?;
    let content = serde_yaml::to_string(&current_runtime_value(app, &app.state::<CoreState>())?)
        .map_err(|e| e.to_string())?;
    upsert_gist_with_client(&client, "https://api.github.com", token, gist_id, &content)
}

pub(crate) fn get_gist_url_value(app: &tauri::AppHandle) -> Result<String, String> {
    let Some(token) = get_github_token(app)? else {
        return Ok(String::new());
    };

    let gists = list_gists(app, &token)?;
    if let Some(gist) = gists
        .iter()
        .find(|gist| gist.description.as_deref() == Some("Auto Synced RouteX Runtime Config"))
    {
        return Ok(gist.html_url.clone());
    }

    let created = upsert_runtime_gist(app, &token, None)?;
    Ok(created.html_url)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn upsert_gist_returns_html_url_directly_from_create_response() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let api_base = format!("http://{}", listener.local_addr().unwrap());
        let server = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut req = [0u8; 1024];
            let _ = stream.read(&mut req);
            let body = r#"{"id":"g1","html_url":"https://gist.github.com/user/g1","description":"Auto Synced RouteX Runtime Config"}"#;
            let response = format!(
                "HTTP/1.1 201 Created\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            stream.write_all(response.as_bytes()).unwrap();
        });

        let client = Client::builder().no_proxy().build().unwrap();
        let created =
            upsert_gist_with_client(&client, &api_base, "test-token", None, "mode: rule\n")
                .unwrap();
        server.join().unwrap();

        assert_eq!(created.html_url, "https://gist.github.com/user/g1");
    }
}
