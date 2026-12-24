// The Breach, small enough to run anywhere. Same field, rules and view as the Minecraft arena, no Minecraft needed.
// The world moves only while a move plays out, so a slow thinker gets a fair match. No input/output in this file.

const STEP = 0.1, SPEED = 4.3, LIFE = 20
export const MOVES = ['walk', 'place', 'break', 'hit', 'shoot', 'wait']
const round = (n) => Math.round(n * 10) / 10 + 0
const cell = (n) => Math.floor(n + 0.5)

/** A small repeatable random source, so a seed always gives the same field and rival. */
export function random(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export class Match {
  constructor(seed, target = 5) {
    this.rnd = random(seed)
    this.target = target
    this.score = [0, 0]
    this.clock = 0
    this.moves = 0
    // x runs from your start to the rival's goal, z to your right.
    const land = 12 + Math.floor(this.rnd() * 3), far = land + 30 + Math.floor(this.rnd() * 8)
    this.map = { land, far, wall: far + 14, goal: far + 21, end: far + 26, shift: Math.floor(this.rnd() * 3) - 1 }
    this.placed = new Map()
    this.kickoff()
  }

  /** Floor height: 0 is void, 1 is floor, more is something standing on it. */
  height(x, z) {
    const m = this.map, extra = this.placed.get(x + ',' + z) || 0
    if (Math.abs(x - m.goal) <= 1 && Math.abs(z) <= 1) return -1
    if (Math.abs(x - m.wall) < 1 && Math.abs(z - m.shift) <= 3) return 9
    if (x < -5 || x > m.end || Math.abs(z) > 7) return x < -5 || x > m.end ? 9 : extra
    return (x <= m.land || x >= m.far || z === 0 ? 1 : 0) + extra
  }

  kickoff() {
    this.me = { x: 0, z: 0, hp: LIFE, wait: 0, arrow: 0 }
    this.foe = { x: this.map.far + 3, z: 0, hp: LIFE, wait: 1, arrow: 2, plan: 'guard', out: 0 }
    this.raid = this.clock + 30 - this.skill() * 3 + this.rnd() * 20
  }

  over() {
    return Math.max(...this.score) >= this.target
  }

  gap() {
    return Math.hypot(this.me.x - this.foe.x, this.me.z - this.foe.z)
  }

  /** Is anything taller than a head between the two players? */
  clear() {
    const n = Math.ceil(this.gap() * 2)
    for (let i = 1; i < n; i++)
      if (this.height(cell(this.me.x + ((this.foe.x - this.me.x) * i) / n), cell(this.me.z + ((this.foe.z - this.me.z) * i) / n)) > 2) return false
    return true
  }

  sees() {
    return !this.foe.out && this.gap() <= 32 && this.clear()
  }

  point(team) {
    this.score[team]++
    this.news.push(team ? 'the rival scored in your goal' : 'YOU SCORED')
    this.placed.clear()
    this.kickoff()
    this.halt = true
  }

  /** Move one body. Returns 'wall', 'fell', 'goal' or undefined. */
  shift(who, dx, dz) {
    const x = who.x + dx, z = who.z + dz
    const here = Math.max(1, this.height(cell(who.x), cell(who.z))), there = this.height(cell(x), cell(z))
    if (there > here + 1) return 'wall'
    who.x = x
    who.z = z
    if (there === -1) return 'goal'
    if (there === 0) return 'fell'
  }

  hurtMe(amount, how) {
    this.me.hp -= amount
    this.halt = true
    if (this.me.hp > 0) return this.news.push(`${how}, you lost ${amount} health`)
    this.news.push(`${how} and you went down. You are back at your start with full health`)
    Object.assign(this.me, { x: 0, z: 0, hp: LIFE, wait: 0 })
  }

  loseFoe(text) {
    this.news.push(text)
    Object.assign(this.foe, { x: this.map.far + 6, z: 0, hp: LIFE, plan: 'guard', out: 7.5 - this.skill() + this.rnd() * 2 })
  }

  /** The rival: guards its end, shoots, strikes, walls off the bridge when it is losing, and sometimes runs for your goal. */
  rival() {
    const f = this.foe, m = this.map, d = this.gap(), sees = this.sees(), skill = this.skill()
    f.wait = Math.max(0, f.wait - STEP)
    f.arrow = Math.max(0, f.arrow - STEP)
    if (f.out > 0) return void (f.out = Math.max(0, f.out - STEP))
    if (f.plan === 'guard' && this.clock > this.raid) {
      f.plan = 'raid'
      this.raid = this.clock + 40 - skill * 5 + this.rnd() * 20
      this.news.push('the rival left its post and is coming for your goal')
      this.halt = true
    }
    if (sees && d <= 2.6 && f.wait === 0) {
      f.wait = 1.3 - skill * 0.1
      if (this.rnd() < 0.55 + skill * 0.07) {
        this.shift(this.me, -1.2, 0)
        this.hurtMe(4 + skill, 'the rival struck you')
      } else this.news.push('the rival swung at you and missed')
      return
    }
    if (sees && d > 7 && d < 19 && f.arrow === 0 && f.plan === 'guard') {
      f.arrow = 5.5 - skill * 0.6
      if (this.rnd() < 0.4 + skill * 0.08) this.hurtMe(4, 'an arrow hit you')
      else this.news.push('an arrow missed you')
      return
    }
    let tx = m.far + 2, tz = 0
    if (f.plan === 'raid') tx = -9
    else if (sees && d < 9 && this.me.x > m.land + 2) [tx, tz] = [this.me.x + 1.5, this.me.z]
    if (f.plan === 'raid' && f.x < -3) return this.point(1)
    // The wall does not break for the rival either. It goes around the nearer end.
    if ((f.x - m.wall) * (tx - m.wall) < 0 && Math.abs(f.x - m.wall) < 3 && Math.abs(f.z - m.shift) < 4) [tx, tz] = [f.x, m.shift + (f.z < m.shift ? -4.5 : 4.5)]
    const dx = tx - f.x, dz = tz - f.z, far = Math.hypot(dx, dz)
    if (far < 0.3 || (f.plan === 'guard' && sees && d < 2)) return
    const speed = (f.plan === 'raid' ? 3.4 : 2.7 + skill * 0.2) * STEP
    const onBridge = f.x > m.land && f.x < m.far
    const got = this.shift(f, (dx / far) * Math.min(speed, far), onBridge ? -f.z : (dz / far) * Math.min(speed, far))
    if (got === 'wall') this.placed.delete(`${cell(f.x + Math.sign(dx))},${cell(f.z)}`)
    if (got === 'fell') this.loseFoe('the rival fell off')
    // From the second goal on, it blocks the bridge while you are far away.
    const spot = m.far - 2
    if (skill > 0 && f.plan === 'guard' && this.me.x < spot - 8 && this.height(spot, 0) < 1 + 2 && this.rnd() < 0.02) {
      this.placed.set(spot + ',0', (this.placed.get(spot + ',0') || 0) + 1)
      if (sees) this.news.push('the rival put a block on the bridge')
    }
  }

  /** The rival tries harder the further ahead you are, so a match stays close and can still be won. */
  skill() {
    return Math.max(0, Math.min(4, 1 + this.score[0] - this.score[1]))
  }

  tick() {
    this.clock += STEP
    this.me.wait = Math.max(0, this.me.wait - STEP)
    this.me.arrow = Math.max(0, this.me.arrow - STEP)
    this.rival()
  }

  /** Play one move. Returns a problem in plain words, or nothing. */
  play(move, ahead, right) {
    this.news = []
    this.halt = false
    if (this.over()) return 'the match is over'
    if (!MOVES.includes(move)) return `unknown move, use one of ${MOVES.join(', ')}`
    const given = ahead !== undefined || right !== undefined
    const a = Number(ahead ?? 0), r = Number(right ?? 0)
    if (!Number.isFinite(a) || !Number.isFinite(r)) return 'ahead and right must be numbers'
    this.moves++
    const me = this.me, near = this.gap() < 6
    const run = (seconds, each) => {
      for (let t = 0; t < seconds - 1e-9 && !this.halt; t += STEP) {
        const score = this.score.join()
        if (each && each() === 'stop') break
        if (this.halt || score !== this.score.join()) break
        this.tick()
        if (!near && this.sees() && this.gap() < 6) {
          this.news.push('the rival is close')
          break
        }
      }
    }
    if (move === 'walk') {
      const far = Math.hypot(a, r)
      if (far < 0.1) return 'say how far, for example {"move":"walk","ahead":10}'
      if (far > 20) return 'one walk covers 20 blocks at most'
      let left = far
      run(6, () => {
        const step = Math.min(SPEED * STEP, left)
        if (step < 0.01) return 'stop'
        const got = this.shift(me, (a / far) * step, (r / far) * step)
        left -= step
        if (got === 'wall') {
          this.news.push('something solid stopped you')
          return 'stop'
        }
        if (got === 'goal') {
          if (me.x > this.map.land) this.point(0)
          return 'stop'
        }
        if (got === 'fell') {
          Object.assign(me, { x: 0, z: 0 })
          this.news.push('you walked off the edge and fell. You are back at your start')
          this.halt = true
        }
      })
    } else if (move === 'wait') run(2)
    else if (move === 'hit') {
      if (!this.sees() || this.gap() > 3.05) return run(0.3), 'no rival within 3 blocks'
      const f = this.foe
      if (this.rnd() < 0.8) {
        f.hp -= 6
        const got = this.shift(f, f.x >= me.x ? 1.5 : -1.5, f.x > this.map.land && f.x < this.map.far && this.rnd() < 0.3 ? 1 : 0)
        if (got === 'fell') this.loseFoe('you knocked the rival off the bridge. It is gone for a few seconds')
        else if (f.hp <= 0) this.loseFoe('you beat the rival. It is gone for a few seconds')
        else this.news.push(`you struck the rival, its health is ${f.hp}`)
      } else this.news.push('your strike missed')
      run(0.7)
    } else if (move === 'shoot') {
      if (me.arrow > 0) return run(0.3), `your arrow is back in ${round(me.arrow)} seconds`
      if (!this.sees() || this.gap() > 24) return run(0.3), 'no rival in sight within 24 blocks'
      me.arrow = 4
      if (this.rnd() < 0.85 - this.gap() / 60) {
        this.foe.hp -= 8
        if (this.foe.hp <= 0) this.loseFoe('your arrow beat the rival. It is gone for a few seconds')
        else this.news.push(`your arrow hit, the rival's health is ${this.foe.hp}`)
      } else this.news.push('your arrow missed')
      run(0.9)
    } else {
      const x = cell(me.x) + (given ? Math.round(a) : 1), z = cell(me.z) + Math.round(r), key = x + ',' + z
      if (Math.max(Math.abs(x - cell(me.x)), Math.abs(z - cell(me.z))) > 4) return 'you can reach 4 blocks'
      if (x <= this.map.land || x >= this.map.far || Math.abs(z) > 6) return 'blocks can only go on or beside the bridge'
      if (x === cell(me.x) && z === cell(me.z)) return 'you are standing there'
      const have = this.placed.get(key) || 0
      if (move === 'break') {
        if (!have) return 'nothing to break there, only placed blocks break'
        if (have > 1) this.placed.set(key, have - 1)
        else this.placed.delete(key)
        this.news.push('block broken')
      } else {
        if (have >= 4) return 'too high'
        if (!this.height(x, z) && ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => this.height(x + i, z + j) > 0)) return 'it must touch another block'
        this.placed.set(key, have + 1)
        this.news.push('block placed')
      }
      run(0.4)
    }
  }

  glyph(x, z) {
    const h = this.height(x, z), extra = this.placed.get(x + ',' + z) || 0
    if (h === -1) return 'G'
    if (x < -8 || x > this.map.end + 3 || Math.abs(z) > 9) return '~'
    if (h === 0) return '~'
    if (h === 1) return '.'
    return extra ? (h === 2 ? 'b' : 'B') : '#'
  }

  free(dx, dz) {
    const says = { '~': 'void', G: "the rival's goal", b: 'one placed block, you step over it', B: 'placed blocks, break them', '#': 'a wall you cannot break' }
    for (let n = 1; n <= 20; n++) {
      const g = this.glyph(cell(this.me.x) + dx * n, cell(this.me.z) + dz * n)
      if (g !== '.') return `${n - 1} free, then ${says[g]}`
    }
    return '20 free'
  }

  /** Everything the player can see, as plain data. */
  view() {
    const me = this.me, sees = this.sees(), cx = cell(me.x), cz = cell(me.z)
    const map = []
    for (let a = 14; a >= -3; a--) {
      let row = String(a).padStart(3) + ' |'
      for (let r = -6; r <= 6; r++) {
        const foe = sees && cell(this.foe.x) === cx + a && cell(this.foe.z) === cz + r
        row += ' ' + (a || r ? (foe ? 'E' : this.glyph(cx + a, cz + r)) : '@')
      }
      map.push(row)
    }
    map.push('      6 5 4 3 2 1 0 1 2 3 4 5 6')
    return {
      score: { you: this.score[0], rival: this.score[1], first_to: this.target },
      health: me.hp,
      arrow: me.arrow > 0 ? `ready in ${round(me.arrow)} s` : 'ready',
      goal: { ahead: round(this.map.goal - me.x), right: round(-me.z) },
      free: { ahead: this.free(1, 0), left: this.free(0, -1), right: this.free(0, 1), back: this.free(-1, 0) },
      rival: sees ? { ahead: round(this.foe.x - me.x), right: round(this.foe.z - me.z), distance: round(this.gap()), health: this.foe.hp } : 'not in sight',
      map
    }
  }
}

export const RULES = [
  'You play one side of a bridge match against one rival. You see through this interface and make every decision yourself.',
  "GOAL. Drop into the rival's goal, a 3 by 3 hole in the floor at the far end. Falling or losing all health sends you back to your start. It costs time, not points.",
  'FIELD. Your island, a bridge 1 block wide with void on both sides, the rival island, then a wall you cannot break. The hole is behind the wall. Walk around one end of the wall, then line up with the hole.',
  'DIRECTIONS. ahead points at the rival goal and never turns. right is to your right. Negative numbers mean back and left. One unit is one block.',
  'MOVES. walk (ahead, right, up to 20 blocks in a straight line, you do not stop at edges). hit (rival within 3 blocks). shoot (rival in sight within 24 blocks, the arrow returns after 4 s). place and break (ahead, right, up to 4 blocks away, on or beside the bridge). wait (2 s).',
  'TIME. The field moves while your move plays out, then holds. A move ends early when something happens, and you get the new view.',
  'MAP, from above. The top row is 14 ahead, your row is 0. @ you, E rival, . floor, ~ void, b one placed block you can step over, B higher placed blocks, # wall, G the hole you need.',
  'TIPS. Walk straight along the bridge with right 0. Look at the map before walking sideways. Shoot when the rival is far, hit when it is within 3.'
]
