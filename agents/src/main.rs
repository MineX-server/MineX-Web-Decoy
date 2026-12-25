// Private MineX clients. No network listener.
// One high-level JSON command per line. Closing stdin disconnects the players.
mod arena;
mod mcp;
mod net;
use arena::{Player, Request};
use horizon_protocol::packets::play::{Clientbound, Serverbound};
use serde_json::{Value, json};
use std::{
    collections::BTreeMap,
    io::{BufRead, Write},
    sync::{Arc, Mutex},
    thread,
    time::{Duration, Instant},
};

type Roster = BTreeMap<String, Arc<Mutex<Player>>>;
fn profiles(blue: u8, red: u8) -> Result<Vec<String>, String> {
    if blue > 4 || red > 4 || (blue == 0 && red == 0) {
        return Err("Choose zero to four per team and at least one bot".into());
    }
    let mut names = Vec::new();
    for i in 1..=4 {
        if i <= blue {
            names.push(format!("MxBlue{i}"));
        }
        if i <= red {
            names.push(format!("MxRed{i}"));
        }
    }
    Ok(names)
}
fn spawn(
    name: String,
    login: String,
    script: Vec<(u64, String)>,
    autojoin: bool,
    auto: bool,
    seed: u64,
) -> Result<Arc<Mutex<Player>>, String> {
    let (mut reader, mut writer) = net::join(&login)?.split();
    let body = Arc::new(Mutex::new(Player::new(name.clone(), autojoin, auto, seed)));
    body.lock().unwrap().login = login;
    body.lock().unwrap().script = script;
    let incoming = body.clone();
    thread::spawn(move || {
        while let Ok((id, data)) = reader.recv() {
            let mut game = incoming.lock().unwrap();
            if game.moving {
                match net::configure(id, &data) {
                    Ok(Some((reply, done))) => {
                        if done {
                            // A new field. Keep who we are and the time, forget the rest.
                            let mut next = Player::new(game.name.clone(), autojoin, auto, seed);
                            next.login = game.login.clone();
                            next.script = game.script.clone();
                            if game.is_pro() {
                                next.go_pro();
                            }
                            next.tick = game.tick;
                            next.raw = std::mem::take(&mut game.raw);
                            *game = next;
                        }
                        game.raw.push(reply);
                    }
                    Ok(None) => {}
                    Err(_) => break,
                }
                continue;
            }
            if id == horizon_protocol::ids::play::clientbound::START_CONFIGURATION {
                game.moving = true;
                game.raw.push(Serverbound::ConfigurationAcknowledged(horizon_protocol::packets::Empty).encode());
                game.raw.push(net::hello());
                continue;
            }
            drop(game);
            if let Ok(packet) = Clientbound::decode(id, &data) {
                let mut game = incoming.lock().unwrap();
                if !game.online {
                    break;
                }
                game.receive(packet);
            }
        }
        incoming.lock().unwrap().online = false;
    });
    let state = body.clone();
    thread::spawn(move || {
        let mut when = Instant::now();
        loop {
            let packets = {
                let mut game = state.lock().unwrap();
                if !game.online {
                    break;
                }
                if game.moving {
                    game.outgoing.clear();
                } else {
                    game.update();
                }
                let game_packets = std::mem::take(&mut game.outgoing);
                let mut all = std::mem::take(&mut game.raw);
                all.extend(game_packets.iter().map(|p| p.encode()));
                all
            };
            if packets.iter().any(|p| writer.send(p).is_err()) {
                state.lock().unwrap().online = false;
                break;
            }
            // Send at 20 Hz. Avoid a burst of old actions after a delayed frame.
            when = (when + Duration::from_millis(50)).max(Instant::now());
            thread::sleep(when.saturating_duration_since(Instant::now()));
        }
        writer.shutdown();
    });
    Ok(body)
}
fn handle(raw: &[u8], players: &Roster) -> Value {
    let bad = |msg: &str| json!({"t":"error","code":msg});
    let Ok(mut value) = serde_json::from_slice::<Value>(raw) else {
        return bad("format");
    };
    if players.len() == 1
        && let Some(fields) = value.as_object_mut()
        && !fields.contains_key("agent")
    {
        fields.insert("agent".into(), json!(players.keys().next().unwrap()));
    }
    let Ok(req) = serde_json::from_value::<Request>(value) else {
        return bad("format");
    };
    match req {
        Request::Perceive { agent } => match players.get(&agent) {
            Some(p) => p.lock().unwrap().snapshot(),
            None => bad("unknown_agent"),
        },
        Request::Pose { agent } => match players.get(&agent) {
            Some(p) => p.lock().unwrap().pose(),
            None => bad("unknown_agent"),
        },
        Request::Path { agent, points } => match players.get(&agent).map(|p| p.lock().unwrap().stroll(&points)) {
            Some(Ok(())) => json!({"t":"path","ok":true}),
            Some(Err(e)) => json!({"t":"path","ok":false,"code":e}),
            None => bad("unknown_agent"),
        },
        Request::Act { agent, what, n, x, z } => match players.get(&agent).map(|p| p.lock().unwrap().act(what, n.unwrap_or(1), x, z)) {
            Some(Ok(())) => json!({"t":"act","ok":true}),
            Some(Err(e)) => json!({"t":"act","ok":false,"code":e}),
            None => bad("unknown_agent"),
        },
        Request::Intent {
            agent,
            id,
            kind,
            x,
            z,
        } => {
            let Some(p) = players.get(&agent) else {
                return bad("unknown_agent");
            };
            let result = p.lock().unwrap().intent(&id, kind, x, z);
            match result {
                Ok(()) => json!({"t":"intent_result","id":id,"ok":true}),
                Err(e) => json!({"t":"intent_result","id":id,"ok":false,"code":e}),
            }
        }
    }
}
fn main() {
    if let Err(e) = run() {
        eprintln!("{e}");
        std::process::exit(1)
    }
}
fn run() -> Result<(), String> {
    let mut seed = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;
    let mut repeat = false;
    let mut fair = false;
    let mut pro = false;
    let mut mcp = false;
    let mut selected = None;
    let mut login = None;
    let mut script = Vec::new();
    let (mut blue, mut red, mut join, mut auto) = (1, 1, false, false);
    let mut args = std::env::args().skip(1);
    while let Some(a) = args.next() {
        match a.as_str() {
            "--blue" => {
                blue = args
                    .next()
                    .and_then(|s| s.parse().ok())
                    .ok_or("Missing blue team size")?
            }
            "--red" => {
                red = args
                    .next()
                    .and_then(|s| s.parse().ok())
                    .ok_or("Missing red team size")?
            }
            "--only" => selected = Some(args.next().ok_or("Specify MxBlue1..4 or MxRed1..4")?),
            "--seed" => {
                seed = args
                    .next()
                    .and_then(|s| s.parse().ok())
                    .ok_or("Expected an integer after --seed")?
            }
            "--mcp" => mcp = true,
            "--as" => login = Some(args.next().ok_or("Missing the account name after --as")?),
            "--type" => {
                let v = args.next().ok_or("Missing SECOND:COMMAND after --type")?;
                let (at, what) = v.split_once(':').ok_or("Use SECOND:COMMAND")?;
                script.push((at.parse::<u64>().map_err(|_| "Use SECOND:COMMAND")? * 20, what.to_string()));
            }
            "--repeat" => repeat = true,
            "--fair" => fair = true,
            "--pro" => pro = true,
            "--join" => join = true,
            "--auto" => {
                auto = true;
                join = true
            }
            "--help" | "-h" => {
                println!(
                    "mx-agents [--blue 0..4 --red 0..4 | --only MxBlue1] [--join | --auto [--repeat] [--fair | --pro]] [--seed N]\nmx-agents --mcp --only MxBlue1"
                );
                return Ok(());
            }
            _ => return Err("Unknown option. See --help.".into()),
        }
    }
    if repeat && !auto {
        return Err("--repeat requires --auto".into());
    }
    if pro && (!auto || fair) {
        return Err("--pro requires --auto and not --fair".into());
    }
    if fair && !join {
        return Err("--fair requires --auto or --join".into());
    }
    if mcp && (selected.is_none() || auto || join) {
        return Err("Use --mcp --only MxBlue1. The agent decides when to join.".into());
    }
    if login.is_some() && selected.is_none() {
        return Err("--as requires --only".into());
    }
    if !script.is_empty() && login.is_none() {
        return Err("--type requires --as".into());
    }
    let names = if let Some(s) = selected {
        if !profiles(4, 4)?.contains(&s) {
            return Err("Unknown practice profile".into());
        }
        vec![s]
    } else {
        profiles(blue, red)?
    };
    // Reserve every profile before logging in. Duplicate offline names would kick an active player.
    let bin = std::env::current_exe().map_err(|e| e.to_string())?;
    let dir = bin
        .parent()
        .ok_or("Missing executable directory")?
        .join(".seats")
        .join(net::port()?.to_string());
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut leases = Vec::new();
    for name in &names {
        let file = std::fs::File::options()
            .create(true)
            .append(true)
            .open(dir.join(name))
            .map_err(|e| e.to_string())?;
        file.try_lock()
            .map_err(|_| format!("{name} is already in use"))?;
        leases.push(file);
    }
    let mut players = Roster::new();
    for name in names {
        let p = spawn(name.clone(), login.clone().unwrap_or(name.clone()), script.clone(), join, auto, seed)?;
        {
            let mut body = p.lock().unwrap();
            body.repeat = repeat;
            body.fair = fair;
            if pro {
                body.go_pro();
            }
        }
        players.insert(name, p);
        thread::sleep(Duration::from_millis(130))
    }
    let info = json!({"t":"hello","world":"arena","players":players.keys().collect::<Vec<_>>(),"protocol":1,"auto":auto,"seed":seed});
    if !mcp {
        println!("{info}");
    }
    let mut session = mcp::Session::default();
    let limit = if mcp { 16384 } else { 2048 };
    let player = players.keys().next().unwrap().clone();
    let mut stdin = std::io::stdin().lock();
    let mut line = Vec::new();
    let mut too_long = false;
    loop {
        let buf = stdin.fill_buf().map_err(|e| e.to_string())?;
        if buf.is_empty() {
            break;
        }
        let len = buf
            .iter()
            .position(|b| *b == b'\n')
            .map_or(buf.len(), |i| i + 1);
        let at_end = buf[len - 1] == b'\n';
        if line.len() + len > limit {
            too_long = true
        }
        if !too_long {
            line.extend_from_slice(&buf[..len]);
        }
        stdin.consume(len);
        if at_end {
            let answer = if mcp {
                if too_long {
                    Some(
                        json!({"jsonrpc":"2.0","id":null,"error":{"code":-32600,"message":"Line too long"}}),
                    )
                } else {
                    session.process(&line, &players, &player)
                }
            } else if too_long {
                Some(json!({"t":"error","code":"size"}))
            } else {
                Some(handle(&line, &players))
            };
            if let Some(answer) = answer
                && writeln!(std::io::stdout(), "{answer}").is_err()
            {
                break;
            }
            too_long = false;
            line.clear()
        }
    }
    for p in players.values() {
        p.lock().unwrap().online = false;
    }
    thread::sleep(Duration::from_millis(85));
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn limits() {
        assert!(profiles(0, 0).is_err());
        assert!(profiles(5, 1).is_err());
        assert_eq!(profiles(4, 4).unwrap().len(), 8);
        assert_eq!(profiles(1, 0).unwrap(), vec!["MxBlue1"]);
    }
    #[test]
    fn validation() {
        let p = Roster::new();
        for raw in [
            r#"{"t":"perceive","agent":"x","extra":0}"#,
            r#"{"t":"intent","agent":"x","id":"abc","kind":"command"}"#,
            r#"{"t":"intent","agent":"x","id":"abc","kind":"goal","extra":1}"#,
        ] {
            assert_eq!(handle(raw.as_bytes(), &p)["code"], "format");
        }
        assert_eq!(
            handle(br#"{"t":"perceive","agent":"x"}"#, &p)["code"],
            "unknown_agent"
        );
    }
}
