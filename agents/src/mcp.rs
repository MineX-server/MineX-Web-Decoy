// One player per MCP session over stdio.
// Tool arguments cannot change the assigned player or server.
use super::{Roster, handle};
use serde_json::{Value, json};

fn err(id: &Value, code: i32, reason: &str) -> Value {
    json!({"jsonrpc":"2.0","id":id,"error":{"code":code,"message":reason}})
}
fn tools() -> Value {
    serde_json::from_str(include_str!("tools.json")).expect("valid tool manifest")
}
fn call(v: &Value, players: &Roster, player: &str) -> Result<Value, &'static str> {
    let mut args = v["params"].get("arguments").cloned().unwrap_or(json!({}));
    let Some(fields) = args.as_object_mut() else {
        return Err("Invalid arguments");
    };
    let t = match v["params"]["name"].as_str() {
        Some("minex_observe") if fields.is_empty() => "perceive",
        Some("minex_act")
            if fields
                .keys()
                .all(|s| matches!(s.as_str(), "kind" | "id" | "x" | "z")) =>
        {
            "intent"
        }
        _ => return Err("Unknown tool or argument"),
    };
    fields.insert("agent".into(), json!(player));
    fields.insert("t".into(), json!(t));
    let mut value = handle(&serde_json::to_vec(&args).unwrap(), players);
    if value["t"] == "perception" {
        // Keep diagnostics in the test protocol. A model only needs the live decision state.
        let mut blocks = value["visible_concrete"].take();
        if let Some(list) = blocks.as_array_mut() {
            list.truncate(10);
        }
        let round = |p: &Value| {
            p.as_array()
                .into_iter()
                .flatten()
                .filter_map(Value::as_f64)
                .map(|v| (v * 10.).round() / 10.)
                .collect::<Vec<_>>()
        };
        let opponents = value["opponents"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|o| json!([o["name"], round(&o["pos"])]))
            .collect::<Vec<_>>();
        value = json!({"t":"perception","agent":player,"online":value["online"],"ready":value["ready"],
            "joined":value["joined"],"active":value["active"],"activity":value["activity"],
            "blue":value["blue"],"red":value["red"],"goals_to_win":value["goals_to_win"],"pos":round(&value["pos"]),"ground":value["ground"],
            "goal":[value["goal_x"],0.5],"health":value["health"],"arrow":value["arrow"],
            "opponents":opponents,"blocks":blocks});
    }
    let failed = value["t"] == "error" || value["ok"] == false;
    Ok(json!({"content":[{"type":"text","text":value.to_string()}],"isError":failed}))
}

#[derive(Default)]
pub struct Session {
    initialized: bool,
    ready: bool,
}
impl Session {
    pub fn process(&mut self, raw: &[u8], players: &Roster, player: &str) -> Option<Value> {
        let Ok(v) = serde_json::from_slice::<Value>(raw) else {
            return Some(err(&Value::Null, -32700, "Invalid JSON"));
        };
        let id = &v["id"];
        if v["jsonrpc"] != "2.0"
            || !v["method"].is_string()
            || !(id.is_null() || id.is_string() || id.is_i64() || id.is_u64())
        {
            return Some(err(&Value::Null, -32600, "Invalid request"));
        }
        let method = v["method"].as_str()?;
        if v.get("id").is_none() {
            if method == "notifications/initialized" && self.initialized {
                self.ready = true;
            }
            return None;
        }
        let result = match method {
            "initialize" => {
                self.initialized = true;
                self.ready = false;
                let version = match v["params"]["protocolVersion"].as_str() {
                    Some(x @ ("2024-11-05" | "2025-03-26" | "2025-06-18" | "2025-11-25")) => x,
                    _ => "2025-06-18",
                };
                json!({"protocolVersion":version,"capabilities":{"tools":{"listChanged":false}},
                    "serverInfo":{"name":"minex-web-decoy","version":env!("CARGO_PKG_VERSION")},
                    "instructions":format!("You control {player} in a private MineX match. Call minex_act with join. Wait for active. The first team to reach goals_to_win in the observation wins. The bridge runs along X at z=0.5. Use goal for the full route or defend to guard your base. Check progress after several seconds.")})
            }
            "ping" => json!({}),
            _ if !self.ready => return Some(err(id, -32002, "Initialize the session first")),
            "tools/list" => tools(),
            "tools/call" => match call(&v, players, player) {
                Ok(r) => r,
                Err(e) => return Some(err(id, -32602, e)),
            },
            _ => return Some(err(id, -32601, "Unknown method")),
        };
        Some(json!({"jsonrpc":"2.0","id":id,"result":result}))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn isolated() {
        let mut api = Session::default();
        let roster = Roster::new();
        let mut deliver =
            |v: Value| api.process(&serde_json::to_vec(&v).unwrap(), &roster, "MxBlue1");
        let list = json!({"jsonrpc":"2.0","id":5,"method":"tools/list"});
        assert_eq!(deliver(list.clone()).unwrap()["error"]["code"], -32002);
        let init=deliver(json!({"jsonrpc":"2.0","id":"a","method":"initialize","params":{"protocolVersion":"2025-06-18"}})).unwrap();
        assert_eq!(init["result"]["protocolVersion"], "2025-06-18");
        assert!(deliver(json!({"jsonrpc":"2.0","method":"notifications/initialized"})).is_none());
        assert_eq!(
            deliver(list).unwrap()["result"]["tools"]
                .as_array()
                .unwrap()
                .len(),
            2
        );
        for args in [
            json!({"agent":"MxRed1","kind":"join","id":"1"}),
            json!({"command":"/list"}),
            json!({"t":"perceive"}),
        ] {
            let r=deliver(json!({"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"minex_act","arguments":args}})).unwrap();
            assert_eq!(r["error"]["code"], -32602);
        }
        let r=deliver(json!({"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"minex_act","arguments":{"id":"j","kind":"shell"}}})).unwrap();
        assert_eq!(r["result"]["isError"], true);
    }
}
