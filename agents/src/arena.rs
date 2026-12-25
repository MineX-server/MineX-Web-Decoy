// Small client-side model for the MineX arena. The server validates each action.
use horizon_protocol::entity_data::Value as Data;
use horizon_protocol::{
    crypto::offline_uuid,
    packets::{
        Empty,
        play::{self as p, Clientbound as C, Serverbound as S},
    },
};
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::HashMap;
type Point = [f64; 3];
type Cell = [i32; 3];
fn cell(p: Point) -> Cell {
    p.map(|v| v.floor() as i32)
}
fn dist(a: Point, b: Point) -> f64 {
    (a[0] - b[0]).hypot(a[2] - b[2]).hypot(a[1] - b[1])
}
fn facing(a: Point, b: Point) -> f32 {
    (-(b[0] - a[0])).atan2(b[2] - a[2]).to_degrees() as f32
}
fn axis(p: Point, axis: usize, delta: f64) -> Point {
    let mut r = p;
    r[axis] += delta;
    r
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum Kind {
    Join,
    Goal,
    MoveTo,
    Stop,
    ReturnHome,
    Jump,
    Hit,
    Build,
    Dig,
    Shoot,
    Leave,
    Defend,
    Auto,
    /// Relative moves for a controller that decides every step. x is ahead, z is right.
    Walk,
    Place,
    Break,
}
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields, tag = "t", rename_all = "snake_case")]
pub enum Request {
    Perceive {
        agent: String,
    },
    Intent {
        agent: String,
        id: String,
        kind: Kind,
        x: Option<f64>,
        z: Option<f64>,
    },
    /// Where everybody stands, for the live view on the web page. Cheap enough to ask ten times a second.
    Pose {
        agent: String,
    },
    /// Walk these points in the waiting lobby.
    Path {
        agent: String,
        points: Vec<[f64; 2]>,
    },
    /// A gesture in the waiting lobby: hop, wave, dance or face a place.
    Act {
        agent: String,
        what: Gesture,
        n: Option<u8>,
        x: Option<f64>,
        z: Option<f64>,
    },
}
#[derive(Clone, Copy, Debug, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum Gesture {
    Hop,
    Wave,
    Dance,
    Face,
}

/// The waiting lobby is an island of its own, south of the field. See tools/lobby.mjs.
fn lobby(p: Point) -> bool {
    // Above it is where spectators float.
    p[2] > 40. && p[1] < 95.
}

#[derive(Default)]
struct Map {
    columns: HashMap<(i32, i32), Box<[u8]>>,
}
impl Map {
    // Java 26.3, protocol 777. The floor mixes full blocks with slabs.
    fn shape(state: i32) -> u8 {
        match state {
            0 => 0,
            // Water, flowers and lily pads of the waiting lobby.
            89..=104 | 2363 | 3813..=3825 | 10654 => 0,
            15299 | 15300 => 1,
            15297 | 15298 => 3,
            17022 | 17025 => 4,
            13090 | 13222 | 13225 => 5,
            _ => 2,
        }
    }
    fn index([x, y, z]: Cell) -> usize {
        ((y - 64) * 256 + (z & 15) * 16 + (x & 15)) as usize
    }
    fn column(&mut self, packet: &p::LevelChunkWithLight) {
        let field = (-3..=2).contains(&packet.x) && (-1..=0).contains(&packet.z);
        if !field && !((-2..=1).contains(&packet.x) && (3..=5).contains(&packet.z)) {
            return;
        }
        let Ok(sections) = packet.chunk.sections(24, 16, 7) else {
            return;
        };
        // Only keep y=64..95, covering this level and both goals.
        let mut column = vec![0; 8192];
        for (i, block) in column.iter_mut().enumerate() {
            *block = Self::shape(sections[8 + i / 4096].states.get(i % 4096));
        }
        self.columns
            .insert((packet.x, packet.z), column.into_boxed_slice());
    }
    fn set(&mut self, p: Cell, state: i32) {
        if (64..96).contains(&p[1])
            && let Some(col) = self.columns.get_mut(&(p[0] >> 4, p[2] >> 4))
        {
            col[Self::index(p)] = Self::shape(state);
        }
    }
    fn kind(&self, loc: Cell) -> u8 {
        if !(64..96).contains(&loc[1]) {
            return 0;
        }
        self.columns
            .get(&(loc[0] >> 4, loc[2] >> 4))
            .map_or(2, |c| c[Self::index(loc)])
    }
    fn solid(&self, p: Point) -> bool {
        match self.kind(cell(p)) {
            0 => false,
            1 => p[1].fract() < 0.5,
            3 => p[1].fract() >= 0.5,
            _ => true,
        }
    }
    fn floor(&self, p: Point) -> f64 {
        let mut y = p[1].floor() - 1.;
        for dx in [-0.299, 0.299] {
            for dz in [-0.299, 0.299] {
                let k = self.kind(cell([p[0] + dx, p[1], p[2] + dz]));
                if k != 0 {
                    y = y.max(p[1].floor() + if k == 1 { 0.5 } else { 1. })
                }
            }
        }
        y
    }
    fn collision(&self, p: Point) -> bool {
        for dx in [-0.299, 0.299] {
            for dz in [-0.299, 0.299] {
                for dy in [0.0, 0.9, 1.79] {
                    if self.solid([p[0] + dx, p[1] + dy, p[2] + dz]) {
                        return true;
                    }
                }
            }
        }
        false
    }
    fn visible_blocks(&self, eye: Point) -> Vec<Cell> {
        let [x, y, z] = cell(eye);
        let mut blocks = Vec::new();
        for a in (x - 6).max(-20)..=(x + 6).min(20) {
            for b in (y - 4).max(72)..=(y + 4).min(85) {
                for c in (z - 5).max(-6)..=(z + 5).min(6) {
                    let dest = [a, b, c];
                    if self.kind(dest) != 4 {
                        continue;
                    }
                    let center = dest.map(|v| v as f64 + 0.5);
                    if self.mine_face(eye, center, 6.5).is_some() {
                        blocks.push(dest);
                    }
                }
            }
        }
        blocks
    }
    fn mine_face(&self, eye: Point, center: Point, reach: f64) -> Option<(u8, Point)> {
        let mut sides = Vec::new();
        for (id, axis_i, delta) in SIDES {
            if (eye[axis_i] - center[axis_i]) * delta < 0.5 {
                continue;
            }
            let dest = axis(center, axis_i, delta * 0.501);
            let d = dist(eye, dest);
            if d <= reach && self.clear(eye, dest) {
                sides.push((id, dest, d));
            }
        }
        sides
            .into_iter()
            .min_by(|a, b| a.2.total_cmp(&b.2))
            .map(|(id, p, _)| (id as u8, p))
    }
    fn clear(&self, from: Point, to: Point) -> bool {
        let n = (dist(from, to) * 8.0).ceil() as i32;
        !(1..n).any(|i| {
            self.solid(std::array::from_fn(|a| {
                from[a] + (to[a] - from[a]) * i as f64 / n as f64
            }))
        })
    }
}

// Java face index, axis and sign of the outward normal.
const SIDES: [(i32, usize, f64); 6] = [
    (1, 1, 1.),
    (0, 1, -1.),
    (2, 2, -1.),
    (3, 2, 1.),
    (4, 0, -1.),
    (5, 0, 1.),
];
pub struct Player {
    pub name: String,
    /// The account name, when it differs from the seat. Tests use it to come in like a person.
    pub login: String,
    /// Commands a simulated person types, each at its own tick. Tests only, and it prints the chat it gets.
    pub script: Vec<(u64, String)>,
    /// Moving to another field behind the same door. Nothing but these answers may be sent meanwhile.
    pub moving: bool,
    pub raw: Vec<Vec<u8>>,
    pub online: bool,
    pub tick: u64,
    map: Map,
    enemies: HashMap<i32, (String, Point)>,
    known: HashMap<u128, String>,
    entity: i32,
    ready: bool,
    pos: Point,
    yaw: f32,
    pitch: f32,
    velocity: Point,
    destination: Option<[f64; 2]>,
    points: u32,
    jump: bool,
    last_health: f32,
    bow: u8,
    seq: i32,
    cooldown: u8,
    pub outgoing: Vec<S>,
    pub repeat: bool,
    join_after: u64,
    auto_join: bool,
    auto: bool,
    joined: bool,
    armed: bool,
    ammo: bool,
    route: std::collections::VecDeque<[f64; 2]>,
    goals: [i32; 2],
    limit: i32,
    bar: String,
    lane: f64,
    role: u8,
    last_attack: u64,
    last_action: u64,
    rivals: std::collections::HashSet<String>,
    aim: u8,
    look_dirty: bool,
    strikes: u32,
    shots: u32,
    style: u64,
    pass: u64,
    pivot: f64,
    last_build: u64,
    digging: Option<(Cell, u8, u8)>,
    built: u32,
    removed: u32,
    deaths: u32,
    voids: u32,
    sprinting: bool,
    budget: f64,
    seen: std::collections::VecDeque<String>,
    warps: u32,
    walking: bool,
    stuck: u8,
    hops: u8,
    waves: u8,
    dance: u16,
    /// The pace of a jump over a gap, while it is in the air.
    leap: f64,
    news: std::collections::VecDeque<(u64, String)>,
    /// A rival for a player that needs seconds for each decision. See `Pace`.
    pub fair: bool,
    /// The house player: a complete one versus one style. See `play_pro`.
    pro: bool,
    plan: Plan,
    near: Option<u64>,
    rest: u64,
    /// Health of the rivals in sight, as the server shows it to every player.
    vitals: HashMap<i32, f32>,
    /// The last health seen of each rival, kept when it is out of sight.
    lives: HashMap<String, f32>,
    /// How often the rival went down since the last goal.
    downs: i32,
    /// Arrows of the house player since it last went in.
    volley: u8,
    fallen: std::collections::HashSet<i32>,
}
/// Timing of the fair rival, in ticks. It gets quicker with every goal it concedes.
#[derive(Clone, Copy, PartialEq, Debug)]
enum Plan {
    Rest,
    Run,
    /// Block the bridge: stay just in front of the rival, strike, and step back when it pushes.
    Press,
    /// Stand off and shoot at a rival that stays at its post.
    Snipe,
    /// Circle it on open ground.
    Duel,
    Hold,
    Dodge,
    Chase,
}
/// What the house player wants, from the point of view of its own run. Its start is at -34 and the rival's goal at 43.
fn choose(me: f64, rival: Option<(f64, f64, f32)>, health: f32, ammo: bool) -> Plan {
    let Some((him, far, its)) = rival else {
        return Plan::Run;
    };
    if him < me - 1.5 {
        // It got past. Race it only when we are clearly nearer to the hole than it is, otherwise stop it.
        return if 43. - me + 2. < him + 43. { Plan::Run } else { Plan::Chase };
    }
    if me > 20.5 {
        // On its island. Fight while we are the stronger one, or slip by when the way is open.
        return if far < 5. && health >= its && me < 36. { Plan::Duel } else { Plan::Run };
    }
    if me < -20.5 {
        // At home. Let it come over the narrow bridge and meet it with arrows from the side.
        return if him > 21. && ammo { Plan::Run } else if far < 5. { Plan::Hold } else { Plan::Dodge };
    }
    // Health never comes back during a life, so there is nothing to gain from hiding.
    if far < 6. { Plan::Press } else { Plan::Run }
}
#[derive(Clone, Copy, PartialEq, Debug)]
struct Pace {
    /// How long somebody has to be within reach before the first strike.
    windup: u64,
    strike: u64,
    shoot: u64,
    /// Between a strike and an arrow, so the two never arrive together.
    switch: u64,
    /// How long it stays at its start after it was killed or fell.
    rest: u64,
}
impl Pace {
    fn after(conceded: i32) -> Self {
        // Below zero it gives a visitor that keeps dying without a goal more room.
        let n = conceded.clamp(-6, 4) as i64;
        Self {
            windup: (24 - 3 * n) as u64,
            strike: (64 - 8 * n) as u64,
            shoot: (180 - 25 * n.min(0) - 15 * n.max(0)) as u64,
            switch: (40 - 5 * n) as u64,
            // A visitor needs about 20 seconds from the news of a knockout to the hole.
            rest: (160 - 70 * n.min(0) - 20 * n.max(0)) as u64,
        }
    }
}
impl Player {
    fn end(&self) -> f64 {
        if self.name.starts_with("MxBlue") {
            44.5
        } else {
            -43.5
        }
    }
    pub fn new(name: String, auto_join: bool, auto: bool, seed: u64) -> Self {
        let rivals = if name.starts_with("MxBlue") {
            "MxRed"
        } else {
            "MxBlue"
        };
        let known = (1..=4)
            .map(|n| {
                let v = format!("{rivals}{n}");
                (offline_uuid(&v), v)
            })
            .collect();
        let role = name.chars().last().unwrap().to_digit(10).unwrap() as u8;
        let style = seed
            .wrapping_add(u64::from(role) * 13 + if name.starts_with("MxBlue") { 0 } else { 101 });
        Self {
            repeat: false,
            join_after: 25,
            style,
            pass: 0,
            pivot: 0.,
            last_build: 0,
            digging: None,
            built: 0,
            removed: 0,
            deaths: 0,
            voids: 0,
            sprinting: false,
            rivals: Default::default(),
            aim: 0,
            look_dirty: false,
            strikes: 0,
            shots: 0,
            auto_join,
            auto,
            joined: false,
            armed: false,
            ammo: false,
            route: Default::default(),
            goals: [0, 0],
            limit: 0,
            bar: String::new(),
            lane: if role % 2 == 1 { 4.5 } else { -3.5 },
            role,
            last_attack: 0,
            last_action: 0,
            login: name.clone(),
            script: Vec::new(),
            moving: false,
            raw: Vec::new(),
            name,
            online: true,
            tick: 0,
            map: Map::default(),
            enemies: HashMap::new(),
            known,
            entity: -1,
            ready: false,
            pos: [0.; 3],
            yaw: 0.,
            pitch: 0.,
            velocity: [0.; 3],
            destination: None,
            points: 0,
            jump: false,
            last_health: 20.0,
            bow: 0,
            seq: 0,
            cooldown: 0,
            outgoing: Vec::new(),
            budget: 3.,
            seen: Default::default(),
            warps: 0,
            walking: false,
            stuck: 0,
            hops: 0,
            waves: 0,
            dance: 0,
            leap: 0.,
            news: Default::default(),
            fair: false,
            pro: false,
            plan: Plan::Rest,
            near: None,
            rest: 0,
            vitals: HashMap::new(),
            volley: 0,
            downs: 0,
            lives: HashMap::new(),
            fallen: Default::default(),
        }
    }
    fn pace(&self) -> Option<Pace> {
        self.fair.then(|| {
            // Gentle until the visitor has found the way in once, then a little harder with every goal.
            let scored = self.goals[usize::from(self.end() > 0.)].clamp(0, 4);
            Pace::after([-4, -2, -1, 0, 1][scored as usize] - self.downs.min(4))
        })
    }
    fn variation(&self, slot: u64) -> u64 {
        // Vary practice bot timing independently of the rules enforced by the server.
        let cycle = self.pass.wrapping_mul(127).wrapping_add(slot);
        let k = self
            .style
            .wrapping_mul(65537)
            .wrapping_add(cycle)
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        (k ^ (k >> 23)).wrapping_mul(1380596713) >> 32
    }
    fn reset(&mut self) {
        self.velocity = [0.; 3];
        self.route.clear();
        self.destination = None;
        self.bow = 0;
        self.aim = 0;
        self.look_dirty = false;
        self.jump = false;
        self.digging = None;
        self.sprinting = false;
        self.cooldown = 0;
        self.pivot = 0.;
        self.pass += 1;
        self.walking = false;
        self.stuck = 0;
    }
    fn note(&mut self, text: String) {
        if self.news.len() >= 8 {
            self.news.pop_front();
        }
        self.news.push_back((self.tick, text));
    }
    /// The floor cell `a` blocks ahead of and `r` blocks to the right of the player.
    fn column_at(&self, a: i32, r: i32) -> (i32, i32) {
        let d = self.end().signum() as i32;
        let [x, _, z] = cell(self.pos);
        (x + a * d, z + r * d)
    }
    /// One letter for a column, seen from the player's own height.
    fn glyph(&self, x: i32, z: i32, y: i32) -> char {
        if !self.map.columns.contains_key(&(x >> 4, z >> 4)) {
            return '?';
        }
        if (-1..=1).contains(&z) && (43..=45).contains(&x.abs()) && self.map.kind([x, y, z]) == 0 {
            return if (x > 0) == (self.end() > 0.) { 'G' } else { 'h' };
        }
        let [foot, head] = [0, 1].map(|i| self.map.kind([x, y + i, z]));
        match (foot, head) {
            (0, 0) => match (1..=3).find(|i| self.map.kind([x, y - i, z]) != 0) {
                Some(1) => '.',
                Some(_) => ',',
                None => '~',
            },
            (4, 0) => 'b',
            (_, 0) => 's',
            (0 | 4, 4) | (4, _) => 'B',
            _ => '#',
        }
    }
    /// What a player would notice: a map, a side view, free distance in each direction, rivals and recent events.
    fn view(&self) -> Value {
        if !self.in_world() {
            return Value::Null;
        }
        let d = self.end().signum();
        let rel = |p: Point| {
            [(p[0] - self.pos[0]) * d, (p[2] - self.pos[2]) * d, p[1] - self.pos[1]]
                .map(|v| (v * 10.).round() / 10.)
        };
        let y = (self.pos[1] + 0.01).floor() as i32;
        let rivals: Vec<_> = self
            .visible(32.)
            .map(|(id, n, p, far)| (n.clone(), p, far, self.vitals.get(&id).map(|h| h.ceil())))
            .collect();
        let at = |x: i32, z: i32| rivals.iter().any(|(_, p, ..)| cell(*p)[0] == x && cell(*p)[2] == z);
        let map: Vec<String> = (-3..=14)
            .rev()
            .map(|a| {
                let row: Vec<String> = (-6..=6)
                    .map(|r| {
                        let (x, z) = self.column_at(a, r);
                        if a == 0 && r == 0 {
                            '@'
                        } else if at(x, z) {
                            'E'
                        } else {
                            self.glyph(x, z, y)
                        }
                        .to_string()
                    })
                    .collect();
                format!("{a:>3} | {}", row.join(" "))
            })
            .collect();
        let side: Vec<String> = (-2..=4)
            .rev()
            .map(|h| {
                let row: Vec<&str> = (-2..=14)
                    .map(|a| {
                        let (x, z) = self.column_at(a, 0);
                        let rival = rivals
                            .iter()
                            .any(|(_, p, ..)| cell(*p)[0] == x && (cell(*p)[2] - z).abs() < 2 && (0..2).contains(&(y + h - cell(*p)[1])));
                        if a == 0 && (0..2).contains(&h) {
                            "@"
                        } else if rival {
                            "E"
                        } else {
                            match self.map.kind([x, y + h, z]) {
                                0 => ".",
                                4 => "B",
                                _ => "#",
                            }
                        }
                    })
                    .collect();
                format!("{h:>3} | {}", row.join(" "))
            })
            .collect();
        let look = |da: i32, dr: i32| {
            for n in 1..=20 {
                let (x, z) = self.column_at(da * n, dr * n);
                let what = match self.glyph(x, z, y) {
                    '.' => continue,
                    '~' => "void",
                    ',' => "lower floor",
                    'G' => "the goal you attack",
                    'h' => "your own goal",
                    'b' => "one placed block, you step over it",
                    's' => "a step, you climb it",
                    'B' => "placed blocks, break them",
                    '?' => "out of sight",
                    _ => "a wall you cannot break",
                };
                return format!("{} free, then {what}", n - 1);
            }
            "20 free".to_string()
        };
        // The wall straight ahead, and how far to step aside to walk past either end of it.
        let wall = (1..=12)
            .find(|&n| {
                let (x, z) = self.column_at(n, 0);
                self.glyph(x, z, y) == '#'
            })
            .map(|n| {
                let open = |side: i32| {
                    (1..=9).find(|&r| {
                        let (x, z) = self.column_at(n, r * side);
                        self.glyph(x, z, y) != '#'
                    })
                };
                json!({"ahead":n - 1,"left":open(-1),"right":open(1)})
            });
        let goal = rel([self.end(), self.pos[1], 0.5]);
        json!({"map":map,"side":side,
            "free":{"ahead":look(1,0),"back":look(-1,0),"left":look(0,-1),"right":look(0,1)},
            "goal":{"ahead":goal[0],"right":goal[1]},"wall":wall,
            "rivals":rivals.iter().map(|(n,p,far,health)|{let r=rel(*p);json!({"name":n,"health":health,"ahead":r[0],"right":r[1],"up":r[2],"distance":(far*10.).round()/10.})}).collect::<Vec<_>>(),
            "news":self.news.iter().filter(|(t,_)|self.tick-t<600).map(|(t,s)|format!("{}s ago: {s}",(self.tick-t)/20)).collect::<Vec<_>>()})
    }
    pub fn receive(&mut self, packet: C) {
        match packet {
            C::SetScore(a) if a.objective == "mxScore" => {
                let team = match a.owner.as_str() {
                    "Blue" => 0,
                    "Red" => 1,
                    "Target" => {
                        self.limit = a.score;
                        return;
                    }
                    _ => return,
                };
                if a.score > self.goals[team] {
                    self.downs = 0;
                    // A goal gives everybody full health.
                    self.lives.clear();
                    let mine = (team == 0) == (self.end() > 0.);
                    self.note(format!("{} scored", if mine { "your team" } else { "the rival" }));
                }
                self.goals[team] = a.score;
            }
            C::SetActionBarText(a) => {
                self.bar = horizon_protocol::text::plain(&a.text, &Default::default());
            }
            C::SystemChat(a) if !a.overlay => {
                if !self.script.is_empty() {
                    eprintln!("[chat] {}", horizon_protocol::text::plain(&a.content, &Default::default()));
                }
            }
            C::SystemChat(a) => {
                self.bar = horizon_protocol::text::plain(&a.content, &Default::default());
            }
            C::PlayerInfoUpdate(u) => {
                for i in u.entries {
                    if let Some(n) = i.name {
                        self.known.insert(i.uuid, n);
                    }
                }
            }
            C::SetPlayerTeam(t) if t.name == "mxBlue" || t.name == "mxRed" => {
                let added = matches!(t.method, 0 | 3);
                let rival = t.name == if self.end() > 0. { "mxRed" } else { "mxBlue" };
                for name in t.players {
                    if name == self.login {
                        if !added && self.joined && self.repeat && self.auto {
                            self.auto_join = true;
                            self.join_after = self.tick + 45;
                        }
                        self.joined = added;
                        if added {
                            self.auto_join = false;
                        } else {
                            self.armed = false;
                        }
                    }
                    if rival && added {
                        self.rivals.insert(name);
                    } else {
                        self.rivals.remove(&name);
                    }
                }
            }
            C::ContainerSetContent(a) if a.container == 0 => {
                if a.items.len() >= 45 {
                    self.armed = a.items[36].as_ref().is_some_and(|i| i.item == 1045);
                    self.ammo = a.items.iter().flatten().any(|i| i.item == 1009);
                }
            }
            C::ContainerSetSlot(a) if a.container == 0 => {
                if a.slot == 36 {
                    self.armed = a.item.as_ref().is_some_and(|i| i.item == 1045);
                }
                if a.slot == 44 {
                    self.ammo = a.item.as_ref().is_some_and(|i| i.item == 1009);
                }
            }
            C::SetPlayerInventory(a) => {
                if a.slot == 0 {
                    self.armed = a.item.as_ref().is_some_and(|i| i.item == 1045);
                }
                if a.slot == 8 {
                    self.ammo = a.item.as_ref().is_some_and(|i| i.item == 1009);
                }
            }
            C::Login(a) => self.entity = a.player_id,
            C::KeepAlive(a) => self.outgoing.push(S::KeepAlive(a)),
            C::Ping(a) => self.outgoing.push(S::Pong(a)),
            C::ChunkBatchFinished(_) => {
                self.outgoing
                    .push(S::ChunkBatchReceived(p::ChunkBatchReceived {
                        chunks_per_tick: 5.,
                    }))
            }
            C::LevelChunkWithLight(a) => self.map.column(&a),
            C::ForgetLevelChunk(a) => {
                self.map.columns.remove(&(a.pos[0], a.pos[1]));
            }
            C::BlockUpdate(a) => self.map.set(a.pos, a.state),
            C::SectionBlocksUpdate(a) => {
                let [x, y, z] = a.section.map(|v| v * 16);
                for v in a.changes {
                    self.map.set(
                        [
                            x + ((v >> 8) & 15) as i32,
                            y + (v & 15) as i32,
                            z + ((v >> 4) & 15) as i32,
                        ],
                        (v >> 12) as i32,
                    );
                }
            }
            C::PlayerPosition(a) => {
                if self.ready && dist(self.pos, a.position) > 3.0 {
                    self.warps += 1;
                    if self.pos[1] < 72. && self.armed {
                        self.note("you fell off and are back at your start".into());
                    }
                    if self.pos[1] < 67. && self.armed {
                        self.voids += 1;
                        self.rest = self.tick + self.pace().map_or(0, |p| p.rest);
                    }
                }
                self.reset();
                for i in 0..3 {
                    self.pos[i] = a.position[i]
                        + if a.relatives & (1 << i) != 0 {
                            self.pos[i]
                        } else {
                            0.0
                        };
                }
                self.yaw = a.yaw + if a.relatives & 8 != 0 { self.yaw } else { 0.0 };
                self.pitch = a.pitch
                    + if a.relatives & 16 != 0 {
                        self.pitch
                    } else {
                        0.0
                    };
                let [x, y, z] = self.pos;
                self.outgoing
                    .push(S::AcceptTeleportation(p::AcceptTeleportation {
                        id: a.teleport,
                        x,
                        y,
                        z,
                        yaw: self.yaw,
                        pitch: self.pitch,
                    }));
                if !self.ready {
                    self.ready = true;
                    self.outgoing.push(S::PlayerLoaded(Empty));
                }
            }
            C::SetHealth(a) => {
                if a.health <= 0. && self.last_health > 0. {
                    self.note("you were killed and go back to your start".into());
                } else if a.health + 0.4 < self.last_health {
                    self.note(format!("you were hit, health {}", a.health.ceil()));
                }
                if a.health <= 0. && self.last_health > 0. {
                    self.deaths += 1;
                    self.rest = self.tick + self.pace().map_or(0, |p| p.rest);
                    self.reset();
                    self.outgoing
                        .push(S::ClientCommand(p::ClientCommand { action: 0 }));
                }
                self.last_health = a.health;
            }
            C::Respawn(_) => {
                self.reset();
                self.last_health = 20.;
                self.ready = false;
            }
            C::SetEntityMotion(a) if a.id == self.entity => self.velocity = a.velocity,
            C::AddEntity(a) => {
                if let Some(n) = self.known.get(&a.uuid) {
                    self.enemies.insert(a.id, (n.clone(), a.position));
                }
            }
            C::SetEntityData(a) if self.enemies.contains_key(&a.id) => {
                let health = a.values.iter().find_map(|v| match v {
                    (9, _, Data::Float(h)) => Some(*h),
                    _ => None,
                });
                if let Some(now) = health {
                    self.vitals.insert(a.id, now);
                    let name = self.enemies[&a.id].0.clone();
                    let before = self.lives.insert(name, now).unwrap_or(20.);
                    // Nobody heals during a life. More health than before means a new life, also when the fall itself was out of sight.
                    if before > 0. && (now <= 0. || now > before + 2.) {
                        self.downs += 1;
                        self.note("the rival went down and starts again at its own end. The way is open, go for the goal now".into());
                    } else if now + 0.4 < before {
                        self.note(format!("the rival was hit, its health is {}", now.ceil()));
                    }
                }
            }
            C::RemoveEntities(a) => {
                for id in a.ids {
                    self.enemies.remove(&id);
                    self.vitals.remove(&id);
                    self.fallen.remove(&id);
                }
            }
            C::TeleportEntity(a) => {
                if let Some((_, p)) = self.enemies.get_mut(&a.id) {
                    *p = a.position;
                }
            }
            C::EntityPositionSync(a) => {
                if let Some((_, p)) = self.enemies.get_mut(&a.id) {
                    *p = a.path.end();
                }
            }
            C::MoveEntityPos(p::MoveEntityPos(m)) | C::MoveEntityPosRot(p::MoveEntityPosRot(m)) => {
                if let Some((_, p)) = self.enemies.get_mut(&m.id)
                    && let Some(d) = m.delta
                {
                    *p = d.end(*p);
                }
            }
            _ => {}
        }
    }
    fn in_world(&self) -> bool {
        let [x, y, z] = cell(self.pos);
        self.ready
            && self.online
            && (65..93).contains(&y)
            && self.map.columns.contains_key(&(x >> 4, z >> 4))
    }
    fn visible(&self, range: f64) -> impl Iterator<Item = (i32, &String, Point, f64)> {
        self.enemies.iter().filter_map(move |(&id, (n, p))| {
            let d = dist(*p, self.pos);
            (self.rivals.contains(n)
                && d <= range
                && self.map.clear(axis(self.pos, 1, 1.62), axis(*p, 1, 1.32)))
            .then_some((id, n, *p, d))
        })
    }
    pub fn snapshot(&self) -> Value {
        let blocks = if self.in_world() {
            self.map.visible_blocks(axis(self.pos, 1, 1.62))
        } else {
            Vec::new()
        };
        let nearby: Vec<_> = self
            .visible(24.)
            .map(|(_, n, p, d)| json!({"name":n,"pos":p,"distance":d}))
            .collect();
        json!({"t":"perception","agent":self.name,"online":self.online,"ready":self.ready,"tick":self.tick,
            "pos":self.pos,"activity":if self.digging.is_some(){"clearing"}else if self.bow>0{"aiming"}else if !self.armed{"waiting"}else if self.auto&&self.role==2{"defending"}else if self.auto{"auto"}else if self.destination.is_some(){"moving"}else{"idle"},"visible_concrete":blocks,"build_attempts":self.built,"dig_attempts":self.removed,
            "deaths":self.deaths,"voids":self.voids,"hits_attempted":self.strikes,"bows_fired":self.shots,"active":self.armed,"joined":self.joined,"lobby":lobby(self.pos),"arrow":self.ammo,"blue":self.goals[0],"red":self.goals[1],"goals_to_win":self.limit,"hud":self.bar,"auto":self.auto,"route_steps":self.route.len(),"health":self.last_health,"goal_x":self.end(),"target":self.destination,"columns":self.map.columns.len(),
            "view":self.view(),"ground":self.in_world()&&self.map.collision(axis(self.pos,1,-0.01)),"warps":self.warps,"falls_in_goal":self.points,"opponents":nearby})
    }
    fn arm(&mut self, slot: i16) {
        self.outgoing
            .push(S::SetCarriedItem(p::SetCarriedItem { slot }));
    }
    pub fn intent(
        &mut self,
        id: &str,
        kind: Kind,
        x: Option<f64>,
        z: Option<f64>,
    ) -> Result<(), &'static str> {
        if !self.online || !self.ready {
            return Err("offline");
        }
        if id.is_empty()
            || id.len() > 40
            || !id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
        {
            return Err("id");
        }
        if self.seen.iter().any(|s| s == id) {
            return Err("duplicate");
        }
        if self.budget < 1.0 {
            return Err("rate_limited");
        }
        if !matches!(
            kind,
            Kind::MoveTo | Kind::Build | Kind::Dig | Kind::Walk | Kind::Place | Kind::Break
        ) && (x.is_some() || z.is_some()) {
            return Err("coordinates");
        }
        if !matches!(kind, Kind::Join | Kind::Leave | Kind::Auto | Kind::Stop) {
            if !self.in_world() {
                return Err("outside_arena");
            }
            let stroll = lobby(self.pos) && matches!(kind, Kind::Walk | Kind::Jump);
            if !self.armed && !stroll {
                return Err("waiting");
            }
        }
        if (self.bow > 0 || self.digging.is_some()) && !matches!(kind, Kind::Stop | Kind::Leave) {
            return Err("busy");
        }
        if !matches!(kind, Kind::Jump | Kind::Hit) {
            self.walking = false;
        }
        match kind {
            Kind::Walk => {
                let (a, r) = (x.unwrap_or(0.), z.unwrap_or(0.));
                if !(a.abs() <= 20. && r.abs() <= 20.) || a.hypot(r) < 0.1 {
                    return Err("bounds");
                }
                let d = self.end().signum();
                self.auto = false;
                self.route.clear();
                self.destination = Some([self.pos[0] + a * d, self.pos[2] + r * d]);
                self.walking = true;
                self.stuck = 0;
            }
            Kind::Place | Kind::Break => {
                let (a, r) = (x.unwrap_or(1.), z.unwrap_or(0.));
                if !(a.abs() <= 5. && r.abs() <= 5.) {
                    return Err("bounds");
                }
                let (cx, cz) = self.column_at(a.round() as i32, r.round() as i32);
                let real = if kind == Kind::Place { Kind::Build } else { Kind::Dig };
                return self.intent(id, real, Some(cx as f64), Some(cz as f64));
            }
            Kind::Join => {
                let team = if self.end() > 0. { 1 } else { 2 };
                self.outgoing.push(S::ChatCommand(p::ChatCommand {
                    command: format!("trigger mx set {team}"),
                }));
            }
            Kind::Goal => {
                self.auto = false;
                self.run_to_goal()
            }
            Kind::Auto => {
                self.auto = true;
                self.role = self.name.as_bytes()[self.name.len() - 1] - b'0';
                self.route.clear();
                self.destination = None;
            }
            Kind::Leave => {
                self.auto = false;
                self.auto_join = false;
                self.outgoing.push(S::ChatCommand(p::ChatCommand {
                    command: "trigger mx set 3".into(),
                }));
            }
            Kind::Defend => {
                self.auto = true;
                self.role = 2;
                self.route.clear();
                self.destination = Some([0.5 - self.end().signum() * 31., 0.5]);
            }
            Kind::ReturnHome => {
                self.auto = false;
                self.route.clear();
                self.destination = Some([if self.end() > 0. { -33.5 } else { 34.5 }, 0.5]);
            }
            Kind::MoveTo => {
                let (Some(x), Some(z)) = (x, z) else {
                    return Err("coordinates");
                };
                if !(-45.5..=46.5).contains(&x) || !(-8.0..=9.0).contains(&z) {
                    return Err("bounds");
                }
                self.auto = false;
                self.route.clear();
                self.destination = Some([x, z]);
            }
            Kind::Stop => {
                self.auto = false;
                self.route.clear();
                self.destination = None;
                if let Some((pos, direction, _)) = self.digging.take() {
                    self.seq += 1;
                    self.outgoing.push(S::PlayerAction(p::PlayerAction {
                        action: 2,
                        pos,
                        direction,
                        sequence: self.seq,
                    }));
                    self.arm(0);
                }
                if self.bow > 0 {
                    self.arm(0);
                    self.bow = 0;
                }
            }
            Kind::Jump => self.jump = true,
            Kind::Hit | Kind::Shoot => {
                if self.cooldown > 0 {
                    return Err("cooldown");
                }
                if kind == Kind::Shoot && !self.ammo {
                    return Err("no_arrow");
                }
                let range = if kind == Kind::Hit { 2.85 } else { 24. };
                let target = self
                    .visible(range)
                    .min_by(|a, b| a.3.total_cmp(&b.3))
                    .map(|(id, _, p, d)| (id, p, d));
                let Some((id, p, d)) = target else {
                    return Err("no_target");
                };
                self.yaw = facing(self.pos, p);
                self.pitch = (self.pos[1] + 0.25 - p[1]).atan2(d).to_degrees() as f32;
                // Reuse this tick's position update. Never send two movements per tick.
                self.aim = if kind == Kind::Shoot { 25 } else { 3 };
                self.look_dirty = true;
                if kind == Kind::Hit {
                    self.strikes += 1;
                    self.arm(0);
                    self.outgoing.push(S::Attack(p::Attack { id }));
                    self.outgoing.push(S::Punch(Empty));
                    self.cooldown = 13;
                } else {
                    self.destination = None;
                    self.route.clear();
                    self.arm(1);
                    self.pitch -= d as f32 * 0.18;
                    self.seq += 1;
                    self.outgoing.push(S::UseItem(p::UseItem {
                        hand: 0,
                        sequence: self.seq,
                        yaw: self.yaw,
                        pitch: self.pitch,
                    }));
                    self.bow = 22;
                    self.cooldown = 22;
                }
            }
            Kind::Build | Kind::Dig => {
                if self.cooldown > 0 {
                    return Err("cooldown");
                }
                let [tx, tz] = match (x, z) {
                    (None, None) => [
                        (self.pos[0] + self.end().signum() * 1.5).floor() as i32,
                        self.pos[2].floor() as i32,
                    ],
                    (Some(a), Some(b)) if a.fract() == 0. && b.fract() == 0. => {
                        [a as i32, b as i32]
                    }
                    _ => return Err("coordinates"),
                };
                if !(-20..=20).contains(&tx) || !(-6..=6).contains(&tz) {
                    return Err("bounds");
                }
                let eye = axis(self.pos, 1, 1.62);
                let h = (72..=85).rev().find(|&y| self.map.kind([tx, y, tz]) != 0);
                match kind {
                    Kind::Build => {
                        let y = h.map_or(79, |v| v + 1);
                        if y > 85 {
                            return Err("height");
                        }
                        let target = [tx, y, tz];
                        let center = target.map(|v| v as f64 + 0.5);
                        if (center[0] - self.pos[0]).abs() < 0.8
                            && (center[2] - self.pos[2]).abs() < 0.8
                            && (center[1] - self.pos[1]) > -0.5
                            && (center[1] - self.pos[1]) < 2.3
                        {
                            return Err("occupied");
                        }
                        let mut surface = None;
                        for (face, a, sign) in SIDES {
                            let support = cell(axis(center, a, -sign));
                            if !matches!(self.map.kind(support), 4 | 5) {
                                continue;
                            }
                            let point = axis(center, a, -sign * 0.499);
                            if (eye[a] - point[a]) * sign < 0.
                                || dist(eye, point) > 4.25
                                || !self.map.clear(eye, point)
                            {
                                continue;
                            }
                            let mut cursor = [0.5; 3];
                            cursor[a] = if sign > 0. { 1. } else { 0. };
                            surface = Some((support, face, cursor, point));
                            break;
                        }
                        let Some((pos, face, cursor, point)) = surface else {
                            return Err("blocked");
                        };
                        self.face(eye, point);
                        self.arm(3);
                        self.seq += 1;
                        self.built += 1;
                        self.outgoing.push(S::UseItemOn(p::UseItemOn {
                            hand: 0,
                            pos,
                            face,
                            cursor,
                            world_border: false,
                            inside: false,
                            sequence: self.seq,
                        }));
                        self.outgoing.push(S::Punch(Empty));
                        self.cooldown = 6;
                    }
                    Kind::Dig => {
                        let Some(y) = h else { return Err("empty") };
                        let pos = [tx, y, tz];
                        if self.map.kind(pos) != 4 {
                            return Err("protected");
                        }
                        self.start_dig(pos)?;
                        self.destination = None;
                        self.route.clear();
                    }
                    _ => unreachable!(),
                }
            }
        }
        self.budget = (self.budget - 1.).max(0.);
        if self.seen.len() >= 128 {
            self.seen.pop_front();
        }
        self.seen.push_back(id.to_string());
        Ok(())
    }
    pub fn stroll(&mut self, points: &[[f64; 2]]) -> Result<(), &'static str> {
        if !self.in_world() || !lobby(self.pos) {
            return Err("outside_lobby");
        }
        if points.len() > 160 || points.iter().any(|[x, z]| x.abs() > 25. || !(48. ..=85.).contains(z)) {
            return Err("bounds");
        }
        self.route = points.iter().copied().collect();
        self.destination = self.route.pop_front();
        self.walking = true;
        self.stuck = 0;
        (self.hops, self.waves, self.dance) = (0, 0, 0);
        Ok(())
    }
    pub fn act(&mut self, what: Gesture, n: u8, x: Option<f64>, z: Option<f64>) -> Result<(), &'static str> {
        if !self.in_world() || !lobby(self.pos) {
            return Err("outside_lobby");
        }
        let n = n.clamp(1, 10);
        match what {
            Gesture::Hop => self.hops = n,
            Gesture::Wave => self.waves = n,
            Gesture::Dance => {
                self.route.clear();
                self.destination = None;
                self.dance = n as u16 * 20;
            }
            Gesture::Face => {
                let (Some(x), Some(z)) = (x, z) else {
                    return Err("coordinates");
                };
                self.yaw = facing(self.pos, [x, self.pos[1], z]);
                self.pitch = 0.;
                self.look_dirty = true;
            }
        }
        Ok(())
    }
    /// One tick of hopping, waving and dancing.
    fn gestures(&mut self) {
        if !lobby(self.pos) {
            (self.hops, self.waves, self.dance) = (0, 0, 0);
            return;
        }
        let ground = self.map.collision(axis(self.pos, 1, -0.01));
        if self.dance > 0 {
            self.dance -= 1;
            // Two bars turning one way, two bars the other way, a hop on every beat and an arm in between.
            self.yaw += if self.dance / 20 % 2 == 0 { 19. } else { -19. };
            self.look_dirty = true;
            if self.dance % 10 == 0 && ground {
                self.jump = true;
            }
            if self.dance % 10 == 5 {
                self.swing();
            }
        }
        if self.hops > 0 && ground && self.tick % 4 == 0 {
            self.hops -= 1;
            self.jump = true;
        }
        if self.waves > 0 && self.tick % 7 == 0 {
            self.waves -= 1;
            self.swing();
        }
    }
    fn swing(&mut self) {
        self.strikes += 1;
        self.outgoing.push(S::Punch(Empty));
    }
    pub fn pose(&self) -> Value {
        let tidy = |v: f64| (v * 100.).round() / 100.;
        let others: Vec<_> = self
            .enemies
            .iter()
            .map(|(id, (n, p))| json!([n, tidy(p[0]), tidy(p[1]), tidy(p[2]), self.vitals.get(id).map(|h| h.ceil())]))
            .collect();
        json!({"t":"pose","ready":self.ready,"at":self.pos.map(tidy),"yaw":self.yaw.round(),"pitch":self.pitch.round(),
            "hp":self.last_health.ceil(),"hits":self.strikes,"shots":self.shots,"moving":self.destination.is_some(),"acting":self.dance > 0 || self.hops > 0 || self.waves > 0,"lobby":lobby(self.pos),"others":others})
    }
    fn start_dig(&mut self, pos: Cell) -> Result<(), &'static str> {
        let [x, y, z] = pos;
        if !(-20..=20).contains(&x)
            || !(72..=85).contains(&y)
            || !(-6..=6).contains(&z)
            || self.map.kind(pos) != 4
        {
            return Err("protected");
        }
        let eye = axis(self.pos, 1, 1.62);
        let center = pos.map(|v| v as f64 + 0.5);
        let Some((direction, point)) = self.map.mine_face(eye, center, 4.25) else {
            return Err("blocked");
        };
        self.face(eye, point);
        self.arm(2);
        self.seq += 1;
        self.removed += 1;
        self.outgoing.push(S::PlayerAction(p::PlayerAction {
            action: 0,
            pos,
            direction,
            sequence: self.seq,
        }));
        self.outgoing.push(S::Punch(Empty));
        self.digging = Some((pos, direction, 9));
        self.cooldown = 12;
        Ok(())
    }

    // A single goal order includes obstacle handling. Only use information in loaded chunks.
    // Jump over one block. With a low ceiling, make a two-block door at the player's feet.
    fn clear_route(&mut self) {
        if self.route.is_empty()
            || self.cooldown != 0
            || self.digging.is_some()
            || self.bow > 0
            || !self.map.collision(axis(self.pos, 1, -0.01))
            || self.pos[1].fract() != 0.
        {
            return;
        }
        let Some([x, _]) = self.destination else {
            return;
        };
        let dir = (x - self.pos[0]).signum();
        if (x - self.pos[0]).abs() < 0.5 || self.pos[0].abs() > 22.5 {
            return;
        }
        let y = self.pos[1] as i32;
        for gap in [0.52, 0.95] {
            let tx = (self.pos[0] + dir * gap).floor() as i32;
            if tx == self.pos[0].floor() as i32 {
                continue;
            }
            for edge in [0., -0.296, 0.296] {
                let z = (self.pos[2] + edge).floor() as i32;
                let low = [tx, y, z];
                let high = [tx, y + 1, z];
                if self.map.kind(high) == 4 {
                    if self.start_dig(high).is_ok() {
                        return;
                    }
                } else if self.map.kind(low) == 4
                    && self.map.kind([tx, y + 2, z]) != 0
                    && self.start_dig(low).is_ok()
                {
                    return;
                }
            }
        }
    }
    fn face(&mut self, eye: Point, point: Point) {
        self.yaw = facing(eye, point);
        self.pitch = (eye[1] - point[1])
            .atan2((eye[0] - point[0]).hypot(eye[2] - point[2]))
            .to_degrees() as f32;
        self.look_dirty = true;
        self.aim = 4;
    }
    /// Tell the player when a rival drops off the bridge.
    fn watch_falls(&mut self) {
        let low: Vec<_> = self
            .enemies
            .iter()
            .filter(|(_, (n, p))| self.rivals.contains(n) && p[1] < 74. && p[0].abs() < 36.)
            .map(|(id, _)| *id)
            .collect();
        for &id in &low {
            if self.fallen.insert(id) {
                self.note("the rival fell off and starts again at its own end".into());
            }
        }
        self.fallen.retain(|id| low.contains(id));
    }
    pub fn update(&mut self) {
        self.tick += 1;
        self.watch_falls();
        self.budget = (self.budget + if self.pro { 0.085 } else { 0.05 }).min(3.);
        self.cooldown = self.cooldown.saturating_sub(1);
        if !self.ready {
            return;
        }
        if self.auto_join && self.tick >= self.join_after {
            // The server ignores this while it prepares the field or finishes a match. Ask again.
            self.join_after = self.tick + 100;
            let _ = self.intent(&format!("entry-{}", self.tick), Kind::Join, None, None);
        }
        if self.armed && self.in_world() && self.last_health > 0. {
            self.clear_route();
        }
        if self.auto
            && self.digging.is_none()
            && self.armed
            && self.in_world()
            && self.bow == 0
            && self.tick % 4 == 0
        {
            self.play();
        }

        if let Some((pos, direction, t)) = self.digging.take() {
            if t > 1 {
                self.digging = Some((pos, direction, t - 1));
                if t == 5 {
                    self.outgoing.push(S::Punch(Empty));
                }
            } else {
                self.seq += 1;
                self.outgoing.push(S::PlayerAction(p::PlayerAction {
                    action: 3,
                    pos,
                    direction,
                    sequence: self.seq,
                }));
                self.arm(0);
            }
        }
        if self.bow > 0 {
            self.bow -= 1;
            if self.bow == 0 {
                self.shots += 1;
                self.outgoing.push(S::PlayerAction(p::PlayerAction {
                    action: 6,
                    pos: [0; 3],
                    direction: 0,
                    sequence: 0,
                }));
                self.arm(0);
            }
        }
        if self.in_world() && (self.armed || lobby(self.pos)) && self.last_health > 0. {
            self.gestures();
            self.walk();
        }
        if let Some(i) = self.script.iter().position(|(t, _)| *t == self.tick) {
            let command = self.script[i].1.clone();
            eprintln!("[typed] /{command}");
            self.outgoing.push(S::ChatCommand(p::ChatCommand { command }));
        }
        self.outgoing.push(S::ClientTickEnd(Empty));
    }
    fn run_to_goal(&mut self) {
        self.route.clear();
        let dir = self.end().signum();
        let progress = dir * (self.pos[0] - 0.5);
        let lane = if self.auto && !self.pro {
            if self.variation(1).is_multiple_of(2) {
                -3.5
            } else {
                4.5
            }
        } else {
            self.lane
        };
        if progress < 33.9 {
            if (self.pos[2] - 0.5).abs() > 0.08 {
                self.route.push_back([self.pos[0], 0.5]);
            }
            self.route.push_back([0.5 + dir * 34., 0.5]);
        }
        if progress < 39.9 {
            if progress < 36.5 {
                self.route.push_back([0.5 + dir * 34., lane]);
            }
            self.route.push_back([0.5 + dir * 41., lane]);
        }
        self.route.push_back([0.5 + dir * 41., 0.5]);
        self.route.push_back([self.end(), 0.5]);
        self.destination = self.route.pop_front();
    }
    pub fn is_pro(&self) -> bool {
        self.pro
    }
    pub fn go_pro(&mut self) {
        self.pro = true;
        self.role = 1;
    }
    /// Strikes, arrows, sidesteps, retreats and races. It sees what a player at its place sees.
    fn play_pro(&mut self) {
        let id = format!("pro-{}", self.tick);
        let dir = self.end().signum();
        let me = (self.pos[0] - 0.5) * dir;
        let target = self
            .visible(30.)
            .min_by(|a, b| a.3.total_cmp(&b.3))
            .map(|(id, _, p, d)| (p, d, self.vitals.get(&id).copied().unwrap_or(20.)));
        // Never faster than a person, and it goes easier on a rival who is behind.
        let mine = usize::from(dir < 0.);
        let lead = (self.goals[mine] - self.goals[1 - mine]).clamp(0, 4) as u64;
        self.near = match target {
            Some((_, d, _)) if d < 2.9 => self.near.or(Some(self.tick)),
            _ => None,
        };
        if self.near.is_some_and(|t| self.tick >= t + 4 + 3 * lead)
            && self.cooldown == 0
            && self.tick > self.last_attack + 12 + 3 * lead
            && self.intent(&id, Kind::Hit, None, None).is_ok()
        {
            self.last_attack = self.tick;
            return;
        }
        let him = target.map(|(p, d, h)| ((p[0] - 0.5) * dir, d, h));
        if let Some((_, d, _)) = him
            && self.ammo
            && d > 5.5
            && d < 21.
            && self.cooldown == 0
            && self.tick > self.last_action + 74 + 12 * lead + self.variation(6) % 24
            && !(me > 20.5 && him.is_some_and(|(h, ..)| h < me))
            && self.intent(&id, Kind::Shoot, None, None).is_ok()
        {
            self.last_action = self.tick;
            self.volley += 1;
            return;
        }
        let plan = choose(me, him, self.last_health, self.ammo);
        // Three arrows from afar for a rival that waits at its post, then go in. A new life of the rival starts the count again.
        let posted = him.is_some_and(|(h, d, _)| h > 21. && d > 17.8 && d < 21.) && me.abs() < 20.;
        if him.is_some_and(|(_, _, h)| h > 19.) && self.volley > 2 && self.tick > self.last_action + 160 {
            self.volley = 0;
        }
        let plan = if posted && self.volley < 3 && plan == Plan::Run { Plan::Snipe } else { plan };
        let changed = plan != self.plan;
        self.plan = plan;
        let wide = me.abs() > 21.5;
        match plan {
            Plan::Rest => {}
            Plan::Run => {
                if changed || self.destination.is_none() {
                    // Pass the wall on the side the rival is not on.
                    let side = target.map_or(self.variation(1).is_multiple_of(2), |(p, ..)| p[2] > 0.5);
                    self.lane = if side { -3.5 } else { 4.5 };
                    self.pivot = 0.;
                    self.run_to_goal();
                }
                if him.is_some_and(|(h, d, _)| h > me && d > 2.9 && d < 4.4) && self.tick % 8 == 0 {
                    self.jump = true;
                }
            }
            Plan::Chase => {
                if let Some((p, ..)) = target {
                    self.route.clear();
                    let z = if (p[0] - 0.5).abs() < 21. { 0.5 } else { p[2].clamp(-6.5, 7.5) };
                    // Line up with the bridge before stepping on it.
                    self.destination = Some(if wide && z == 0.5 && (self.pos[2] - 0.5).abs() > 0.3 {
                        [self.pos[0], 0.5]
                    } else {
                        [p[0], z]
                    });
                }
            }
            Plan::Press => {
                if let Some((h, _, _)) = him {
                    self.route.clear();
                    self.destination = Some([0.5 + dir * (h - 2.3).max(-23.), 0.5]);
                }
            }
            Plan::Snipe => {
                self.route.clear();
                self.destination = None;
            }
            Plan::Duel => {
                if let Some((p, ..)) = target {
                    self.route.clear();
                    let turn = self.tick as f64 / 9.;
                    let x = 0.5 + dir * ((p[0] - 0.5) * dir - 2.2 * turn.cos().abs()).clamp(21.5, 34.);
                    self.destination = Some([x, (p[2] + 2.2 * turn.sin()).clamp(-5.5, 6.5)]);
                }
            }
            Plan::Hold => {
                if let Some((p, ..)) = target {
                    self.route.clear();
                    // Circle a step to one side, then the other, always within reach of the end of the bridge.
                    let step = if (self.tick / 16).is_multiple_of(2) { 1.3 } else { -1.3 };
                    let x = 0.5 + dir * ((p[0] - 0.5) * dir - 2.1).clamp(-31., -22.);
                    self.destination = Some([x, (p[2] + step).clamp(-4.5, 5.5)]);
                }
            }
            Plan::Dodge => {
                if changed || self.destination.is_none() {
                    self.route.clear();
                    let k = self.tick / 7 + self.style;
                    let z = 0.5 + (1.2 + (k % 3) as f64) * if (k / 3).is_multiple_of(2) { 1. } else { -1. };
                    self.destination = Some([0.5 - dir * (25. + (k % 4) as f64), z]);
                }
            }
        }
    }
    fn play(&mut self) {
        if self.pro {
            return self.play_pro();
        }
        if self.tick < self.rest {
            return;
        }
        let id = format!("auto-{}", self.tick);
        let dir = self.end().signum();
        let x = dir * (self.pos[0] - 0.5);
        let in_bridge = x.abs() < 20.;
        let target = self
            .visible(23.)
            .min_by(|a, b| a.3.total_cmp(&b.3))
            .map(|(_, _, p, d)| (p, d));
        let striker = self.role == 1 || self.role == 3;
        // Stagger reaction times so runners have a chance to slip through.
        let turn = match self.role {
            1 => 24,
            2 => 16,
            3 => 20,
            _ => 20,
        } + 4 * (self.variation(2) % 3);
        let offset = 4 * (self.variation(3) % 13);
        let mut react = (self.tick + offset) % turn < 4;
        let mut loaded = self.tick > self.last_action + 102 + self.variation(6) % 30;
        if let Some(pace) = self.pace() {
            self.near = match target {
                Some((_, d)) if d < 2.82 => self.near.or(Some(self.tick)),
                _ => None,
            };
            react = self.near.is_some_and(|t| self.tick >= t + pace.windup)
                && self.tick > self.last_attack + pace.strike
                && self.tick > self.last_action + pace.switch;
            loaded = self.tick > self.last_action + pace.shoot + self.variation(6) % 30
                && self.tick > self.last_attack + pace.switch;
        }
        if let Some((p, d)) = target {
            let ahead = (p[0] - self.pos[0]) * dir;
            // Run past a defender once clear.
            if react
                && d < 2.82
                && (!striker || ahead > 0.0)
                && self.cooldown == 0
                && self.tick > self.last_attack + 13
                && self.intent(&id, Kind::Hit, None, None).is_ok()
            {
                self.last_attack = self.tick;
                return;
            }
            if (self.role == 2 || self.role == 4 && x < -12.)
                && self.ammo
                && d > 6.3
                && d < 17.5
                && loaded
                && self.cooldown == 0
                && self.intent(&id, Kind::Shoot, None, None).is_ok()
            {
                self.last_action = self.tick;
                return;
            }
            if striker && ahead > 2.8 && ahead < 4.9 && in_bridge {
                self.jump = true;
            }
            // A guard leaves the post when a runner reaches the island.
            if self.role == 2 && d < 8. && (p[0] - 0.5) * dir < -21. && p[1] > 78.5 {
                self.destination = Some([p[0].clamp(-34.5, 35.5), p[2].clamp(-3.5, 4.5)]);
                return;
            }
        }
        if in_bridge && self.cooldown == 0 && self.pos[1] == 80. {
            // Widen the path at the edge without sealing off the main route.
            if self.role == 3
                && self.tick > self.last_build + 36
                && self.budget > 1.75
                && x.abs() < 17.
                && (self.pos[2] - 0.5).abs() > 0.51
            {
                let bx = (self.pos[0] + dir * 1.5).floor();
                let bz = (self.pos[2] - 0.5).signum();
                if self.map.kind([bx as i32, 79, bz as i32]) == 0
                    && self.intent(&id, Kind::Build, Some(bx), Some(bz)).is_ok()
                {
                    self.last_build = self.tick;
                    return;
                }
            }
        }
        if self.destination.is_none() {
            if self.role == 2 {
                let pad = 0.5 - dir * (28. + (self.variation(5) % 4) as f64);
                if (pad - self.pos[0]).abs() > 0.3 || (self.pos[2] - 0.5).abs() > 0.3 {
                    self.destination = Some([pad, 0.5]);
                }
            } else {
                // Vary the crossing position on each life.
                let side = if self.role == 3 { -dir } else { dir };
                self.pivot = side
                    * if self.role == 3 {
                        0.55
                    } else if self.role == 4 {
                        -0.1
                    } else {
                        0.215
                    };
                if self.variation(4).is_multiple_of(2) {
                    self.pivot *= -1.;
                }
                self.run_to_goal();
            }
        }
    }
    fn walk(&mut self) {
        let mut jump = self.jump;
        self.jump = false;
        let ground = self.map.collision(axis(self.pos, 1, -0.01));
        let mut wish = [0.; 3];
        let sprint = self.auto
            && self.role != 2
            && self.digging.is_none()
            && self.destination.is_some()
            && self.aim == 0
            && self.bow == 0;
        if self.sprinting != sprint {
            self.sprinting = sprint;
            self.outgoing.push(S::PlayerCommand(p::PlayerCommand {
                id: self.entity,
                action: if sprint { 1 } else { 2 },
                data: 0,
            }));
        }
        if self.digging.is_none()
            && let Some([x, mut z]) = self.destination
        {
            let crossing = self.auto
                && self.role != 2
                && (self.pos[0] - 0.5).abs() < 19.
                && (z - 0.5).abs() < 0.01
                && (x - 0.5) * self.end().signum() > 30.;
            if crossing {
                z += self.pivot;
            }
            let dx = x - self.pos[0];
            let dz = z - self.pos[2];
            let horizontal = dx.hypot(dz);
            if horizontal <= 0.055 {
                self.destination = self.route.pop_front();
            } else {
                // Line up with the single-block bridge.
                let center = (z - 0.5).abs() < 0.01
                    && dz.abs() > 0.06
                    && self.pos[0].abs() > 20.
                    && self.pos[0].abs() < 36.;
                let shift = crossing && (self.pos[2] - z).abs() > 0.06;
                let dir = if center {
                    [0., 0., dz.signum()]
                } else if shift {
                    let side = (dz * 3.6).clamp(-0.66, 0.66);
                    [(1. - side * side).sqrt() * dx.signum(), 0., side]
                } else {
                    [dx / horizontal, 0., dz / horizontal]
                };
                let speed = if center {
                    dz.abs().min(0.20)
                } else {
                    horizontal.min(if sprint { 0.264 } else { 0.205 })
                };
                if ground {
                    self.leap = 0.;
                }
                let speed = if self.leap > 0. { speed.min(self.leap) } else { speed };
                for i in [0, 2] {
                    wish[i] = dir[i] * speed;
                }
                if self.aim == 0 {
                    self.yaw = facing(self.pos, axis(axis(self.pos, 0, wish[0]), 2, wish[2]));
                    self.pitch = 0.;
                }
                let front = axis(axis(self.pos, 0, dir[0] * 0.68), 2, dir[2] * 0.68);
                if self.map.collision(axis(front, 1, 0.51))
                    && !self.map.collision(axis(front, 1, 1.01))
                {
                    jump = true;
                }
                // Stepping stones: jump when the floor ends and there is another one two steps on.
                let hole = |d: f64| {
                    let p = axis(axis(self.pos, 0, dir[0] * d), 2, dir[2] * d);
                    !self.map.solid(axis(p, 1, -0.01)) && !self.map.solid(axis(p, 1, -1.01))
                };
                if lobby(self.pos) && ground && horizontal > 1.2 && hole(0.3) && !hole(1.8) {
                    jump = true;
                    // Land on the middle of the next stone: a jump lasts twelve ticks.
                    let i = if dir[0].abs() > dir[2].abs() { 0 } else { 2 };
                    let next = self.pos[i].floor() + 0.5 + 2. * dir[i].signum();
                    self.leap = ((next - self.pos[i]).abs() / 12.).min(0.205);
                }
            }
        }
        if jump && ground {
            self.velocity[1] = 0.42
        }
        if !ground || self.velocity[1] > 0.0 {
            self.velocity[1] = self.velocity[1].max(-0.94);
            let p = axis(self.pos, 1, self.velocity[1]);
            if self.map.collision(p) {
                if self.velocity[1] < 0. {
                    self.pos[1] = self.map.floor(p);
                }
                self.velocity[1] = 0.;
            } else {
                self.pos = p;
                self.velocity[1] = (self.velocity[1] - 0.08) * 0.98;
            }
        } else {
            self.velocity[1] = 0.;
        }
        let before = self.pos;
        for i in [0, 2] {
            let p = axis(self.pos, i, self.velocity[i] + wish[i]);
            if !self.map.collision(p) {
                self.pos = p;
            } else if ground && !self.map.collision(axis(p, 1, 0.5)) {
                self.pos = axis(p, 1, 0.5);
            }
            self.velocity[i] *= if ground { 0.54 } else { 0.91 };
        }
        // A hand-steered player who runs into something stops and is told so.
        if self.walking && self.destination.is_some() {
            let moved = (self.pos[0] - before[0]).hypot(self.pos[2] - before[2]);
            self.stuck = if moved < 0.02 && self.digging.is_none() { self.stuck + 1 } else { 0 };
            if self.stuck > 12 {
                self.route.clear();
                self.walking = false;
                self.destination = None;
                self.note("something solid stopped your walk".into());
            }
        }
        if self.pos[1] < 79.
            && (self.pos[0] - self.end()).abs() < 1.5
            && (self.pos[2] - 0.5).abs() < 1.5
            && self.destination.take().is_some()
        {
            self.points += 1;
        }
        let [x, y, z] = self.pos;
        let grounded = self.map.collision(axis(self.pos, 1, -0.01)) && self.velocity[1] <= 0.;
        self.aim = self.aim.saturating_sub(1);
        if self.look_dirty
            || self.destination.is_some()
            || self.velocity.iter().any(|v| v.abs() > 0.001)
            || self.tick % 20 == 0
            || !grounded
        {
            self.look_dirty = false;
            self.outgoing.push(S::PlayerInput(p::PlayerInput {
                flags: u8::from(self.destination.is_some())
                    | (u8::from(jump) << 4)
                    | (u8::from(self.sprinting) << 6),
            }));
            self.outgoing.push(S::MovePlayerPosRot(p::MovePlayerPosRot {
                x,
                y,
                z,
                yaw: self.yaw,
                pitch: self.pitch,
                flags: u8::from(grounded),
            }));
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn house_player_picks_a_sensible_plan() {
        assert_eq!(choose(-30., None, 20., true), Plan::Run);
        assert_eq!(choose(0., Some((8., 8., 20.)), 20., true), Plan::Run);
        assert_eq!(choose(0., Some((4., 4., 20.)), 20., true), Plan::Press, "nobody walks past us on the bridge");
        assert_eq!(choose(-28., Some((-24., 4., 20.)), 20., true), Plan::Hold, "the rival reached the island");
        assert_eq!(choose(-28., Some((0., 28., 20.)), 20., false), Plan::Dodge);
        assert_eq!(choose(5., Some((-10., 15., 20.)), 20., true), Plan::Chase, "it is nearer to our hole");
        assert_eq!(choose(30., Some((-2., 32., 20.)), 20., true), Plan::Run, "we are nearer to its hole");
        assert_eq!(choose(27., Some((30., 3., 9.)), 15., true), Plan::Duel, "we are the stronger one");
        assert_eq!(choose(27., Some((30., 3., 20.)), 6., true), Plan::Run, "too hurt to fight");
    }
    #[test]
    fn walks_the_lobby_without_a_sword_but_never_the_field() {
        let mut p = Player::new("MxRed1".into(), false, false, 7);
        for x in -1..=0 {
            for z in [0, 4] {
                // A floor at y=79 and air above it.
                let mut c = vec![0u8; 8192];
                c[15 * 256..16 * 256].fill(2);
                p.map.columns.insert((x, z), c.into_boxed_slice());
            }
        }
        p.ready = true;
        p.pos = [0.5, 80., 70.5];
        assert!(p.stroll(&[[0.5, 74.5], [-3.5, 74.5]]).is_ok());
        assert_eq!(p.stroll(&[[0.5, 20.]]), Err("bounds"));
        for _ in 0..120 {
            p.update();
        }
        assert!((p.pos[0] + 3.5).abs() < 0.1 && (p.pos[2] - 74.5).abs() < 0.1, "{:?}", p.pos);
        assert_eq!(p.intent("a", Kind::Shoot, None, None), Err("waiting"));
        p.pos = [0.5, 80., 0.5];
        assert_eq!(p.stroll(&[[0.5, 74.5]]), Err("outside_lobby"));
        assert_eq!(p.intent("b", Kind::Walk, Some(3.), None), Err("waiting"));
    }
    #[test]
    fn jumps_over_stepping_stones_and_climbs_steps() {
        let mut p = Player::new("MxRed1".into(), false, false, 7);
        // Stones at x=0, 2 and 4 with water between them, then three steps up.
        let mut c = vec![0u8; 8192];
        for z in 0..16 {
            for x in [0, 2, 4, 5, 6, 7, 8, 9] {
                for y in 13..=15 + (x as usize).saturating_sub(5).min(3) {
                    c[y * 256 + z * 16 + x] = 2;
                }
            }
        }
        p.map.columns.insert((0, 4), c.into_boxed_slice());
        p.ready = true;
        p.pos = [0.5, 80., 70.5];
        assert!(p.stroll(&[[9.5, 70.5]]).is_ok());
        let mut low = 80f64;
        for _ in 0..200 {
            p.update();
            low = low.min(p.pos[1]);
        }
        assert!(low > 79.9 && (p.pos[0] - 9.5).abs() < 0.1 && p.pos[1] == 83., "{:?} {low}", p.pos);
        assert!(p.act(Gesture::Hop, 2, None, None).is_ok());
        let mut top = 0f64;
        for _ in 0..40 {
            p.update();
            top = top.max(p.pos[1]);
        }
        assert!(top > 84.2 && p.hops == 0);
    }
    #[test]
    fn fair_rival_gets_quicker_but_never_instant() {
        let mut rival = Player::new("MxRed2".into(), false, true, 7);
        assert!(rival.pace().is_none());
        rival.fair = true;
        rival.goals = [0, 4];
        assert_eq!(rival.pace(), Some(Pace::after(-4)), "gentle at first, and its own goals do not count");
        rival.goals = [3, 0];
        assert_eq!(rival.pace(), Some(Pace::after(0)));
        for n in -6..4 {
            let (a, b) = (Pace::after(n), Pace::after(n + 1));
            assert!(b.windup < a.windup && b.strike < a.strike && b.shoot < a.shoot && b.rest < a.rest);
        }
        assert!(Pace::after(9).strike >= 32 && Pace::after(9).rest >= 80);
    }
}
