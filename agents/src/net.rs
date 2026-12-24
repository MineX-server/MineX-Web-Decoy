// Adapted from Horizon crates/horizon-bots/src/main.rs, 8df429a.
// Copyright (c) 2026 Ludovic Marie and the Horizon contributors.
// MIT license. Full terms in HORIZON-LICENSE.txt.
use horizon_protocol::{
    PROTOCOL_VERSION,
    connection::Connection,
    crypto::offline_uuid,
    ids,
    packets::{
        Empty, configuration,
        handshake::{self, Intention},
        login::{self, ServerHello},
    },
};
use sha2::{Digest, Sha256};
use std::time::Duration;

pub const HOST: &str = "127.0.0.1";
const PORT: u16 = 25983;

/// Always loopback. MX_PORT selects another private instance on the same host.
pub fn port() -> Result<u16, String> {
    match std::env::var("MX_PORT") {
        Ok(v) => v.parse().map_err(|_| "MX_PORT must be a port number".into()),
        Err(_) => Ok(PORT),
    }
}

/// Velocity's modern player forwarding. A server behind Velocity trusts only logins signed with its secret, so our own
/// players can join it directly on loopback while nobody else can pretend to be one. MX_FORWARDING names the secret file.
fn forwarded(name: &str, secret: &[u8]) -> Vec<u8> {
    let mut data = vec![1u8]; // format version
    for text in ["127.0.0.1", name] {
        data.push(text.len() as u8); // both are far below 128 bytes, so the length is one byte
        data.extend_from_slice(text.as_bytes());
        if text != name {
            data.extend_from_slice(&offline_uuid(name).to_be_bytes());
        }
    }
    data.push(0); // no skin
    let mut out = hmac(secret, &data).to_vec();
    out.extend(data);
    out
}

/// HMAC-SHA256, RFC 2104.
fn hmac(key: &[u8], data: &[u8]) -> [u8; 32] {
    let mut block = [0u8; 64];
    if key.len() > 64 {
        block[..32].copy_from_slice(&Sha256::digest(key));
    } else {
        block[..key.len()].copy_from_slice(key);
    }
    let inner = Sha256::new().chain_update(block.map(|b| b ^ 0x36)).chain_update(data).finalize();
    Sha256::new().chain_update(block.map(|b| b ^ 0x5c)).chain_update(inner).finalize().into()
}

fn secret() -> Result<Option<Vec<u8>>, String> {
    match std::env::var("MX_FORWARDING") {
        Ok(file) => Ok(Some(std::fs::read_to_string(&file).map_err(|e| format!("{file}: {e}"))?.trim().as_bytes().to_vec())),
        Err(_) => Ok(None),
    }
}

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

/// Handshake, offline login and configuration; returns the connection in the play state.
pub fn join(name: &str) -> Result<Connection, String> {
    let port = port()?;
    let secret = secret()?;
    let mut c = Connection::connect(HOST, port, Duration::from_secs(10)).map_err(err)?;
    c.send(
        &handshake::Serverbound::Intention(Intention {
            protocol: PROTOCOL_VERSION,
            host: HOST.into(),
            port,
            intent: handshake::LOGIN,
        })
        .encode(),
    )
    .map_err(err)?;
    c.send(
        &login::Serverbound::Hello(ServerHello {
            name: name.into(),
            uuid: offline_uuid(name),
        })
        .encode(),
    )
    .map_err(err)?;
    loop {
        let (id, body) = c.recv().map_err(err)?;
        match login::Clientbound::decode(id, &body).map_err(err)? {
            login::Clientbound::Compression(p) => c.set_compression(p.threshold),
            login::Clientbound::LoginFinished(_) => {
                c.send(&login::Serverbound::LoginAcknowledged(Empty).encode())
                    .map_err(err)?;
                break;
            }
            login::Clientbound::Disconnect(p) => return Err(format!("refused: {}", p.reason_json)),
            login::Clientbound::Hello(_) => {
                return Err("the server is in online mode; bots need online-mode=false".into());
            }
            login::Clientbound::CustomQuery(p) => c
                .send(
                    &login::Serverbound::CustomQueryAnswer(login::CustomQueryAnswer {
                        transaction: p.transaction,
                        payload: secret
                            .as_ref()
                            .filter(|_| p.channel == "velocity:player_info")
                            .map(|key| forwarded(name, key)),
                    })
                    .encode(),
                )
                .map_err(err)?,
            login::Clientbound::CookieRequest(p) => c
                .send(
                    &login::Serverbound::CookieResponse(login::CookieResponse {
                        key: p.key,
                        payload: None,
                    })
                    .encode(),
                )
                .map_err(err)?,
            login::Clientbound::Unknown(..) => {}
        }
    }
    c.send(&hello()).map_err(err)?;
    loop {
        let (id, body) = c.recv().map_err(err)?;
        if let Some((reply, done)) = configure(id, &body)? {
            c.send(&reply).map_err(err)?;
            if done {
                return Ok(c);
            }
        }
    }
}
/// The first thing a client says in the configuration phase.
pub fn hello() -> Vec<u8> {
    configuration::Serverbound::ClientInformation(configuration::ClientInformation::new(5)).encode()
}
/// Answer one configuration packet. True means the phase is over and the game starts.
pub fn configure(id: i32, body: &[u8]) -> Result<Option<(Vec<u8>, bool)>, String> {
    use configuration::{Clientbound as In, Serverbound as Out};
    use ids::configuration::clientbound as cb;
    if ![
        cb::SELECT_KNOWN_PACKS,
        cb::KEEP_ALIVE,
        cb::PING,
        cb::CODE_OF_CONDUCT,
        cb::COOKIE_REQUEST,
        cb::DISCONNECT,
        cb::FINISH_CONFIGURATION,
    ]
    .contains(&id)
    {
        return Ok(None);
    }
    let reply = match In::decode(id, body).map_err(err)? {
        In::SelectKnownPacks(p) => Out::SelectKnownPacks(p),
        In::KeepAlive(p) => Out::KeepAlive(p),
        In::Ping(p) => Out::Pong(p),
        In::CodeOfConduct(_) => return Err("The code of conduct must be accepted by a human".into()),
        In::CookieRequest(p) => Out::CookieResponse(configuration::CookieResponse {
            key: p.key,
            payload: None,
        }),
        In::Disconnect(p) => {
            let reason = horizon_protocol::text::plain(&p.reason, &Default::default());
            return Err(format!("disconnected during configuration: {reason}"));
        }
        In::FinishConfiguration(_) => return Ok(Some((Out::FinishConfiguration(Empty).encode(), true))),
        _ => return Ok(None),
    };
    Ok(Some((reply.encode(), false)))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn hmac_matches_rfc_4231() {
        let hex = |b: &[u8]| b.iter().map(|x| format!("{x:02x}")).collect::<String>();
        assert_eq!(hex(&hmac(b"Jefe", b"what do ya want for nothing?")), "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
        let f = forwarded("MxBlue1", b"k");
        assert_eq!(f.len(), 32 + 1 + 10 + 16 + 8 + 1);
        assert_eq!(f[..32], hmac(b"k", &f[32..]));
    }
}
