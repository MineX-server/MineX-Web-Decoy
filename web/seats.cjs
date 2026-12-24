// Loopback lab only. A ticket never authorizes anything outside its assigned practice seat.
'use strict'
const { randomBytes } = require('node:crypto')
const { spawn } = require('node:child_process')
const { join } = require('node:path')
const { createInterface } = require('node:readline')
const { once } = require('node:events')

const ticketTTL = 120_000,
  sessionTTL = 20 * 60_000
const secret = () => randomBytes(32).toString('base64url')
const fail = (status, code) => Object.assign(new Error(code), { status, code })
const actions = new Set([
  'goal',
  'defend',
  'move_to',
  'return_home',
  'hit',
  'shoot',
  'jump',
  'stop',
  'auto',
  'build',
  'dig',
  'join',
  'leave',
  'walk',
  'place',
  'break'
])

function valid(input) {
  if (!input || Object.getPrototypeOf(input) !== Object.prototype) return false
  if (input.t === 'perceive') return Object.keys(input).length === 1
  return (
    input.t === 'intent' &&
    actions.has(input.kind) &&
    typeof input.id === 'string' &&
    /^[a-zA-Z0-9_-]{1,40}$/.test(input.id) &&
    Object.keys(input).every((k) => ['t', 'kind', 'id', 'x', 'z'].includes(k)) &&
    ['x', 'z'].every((k) => !(k in input) || Number.isFinite(input[k]))
  )
}

function compact(view) {
  if (view.t !== 'perception') return view
  const round = (pos) => pos.map((n) => Math.round(n * 10) / 10)
  const matchClock = view.hud.match(/\b(\d{1,2}:\d\d|FINAL)\b/)
  return {
    t: view.t,
    agent: view.agent,
    joined: view.joined,
    active: view.active,
    activity: view.activity,
    score: [view.blue, view.red],
    goals_to_win: view.goals_to_win,
    clock: matchClock?.[0] || null,
    hp: Math.round(view.health * 10) / 10,
    arrow: view.arrow,
    pos: round(view.pos),
    goal: [view.goal_x, 0.5],
    opponents: view.opponents.map((p) => [p.name, ...round(p.pos)]),
    blocks: view.visible_concrete.slice(0, 10),
    view: view.view
  }
}

class Body {
  constructor(name, args = ['--join'], env = process.env) {
    const pass = Object.fromEntries(['PATH', 'MX_PORT', 'MX_FORWARDING', 'MX_SEATS'].filter((k) => env[k]).map((k) => [k, env[k]]))
    this.proc = spawn(join(__dirname, '../agents/mx-agents'), ['--only', name, ...args], { stdio: ['pipe', 'pipe', 'ignore'], env: pass })
    this.proc.once('error', () => {
      this.failed = true
    })
    this.proc.stdin.on('error', () => {
      this.failed = true
    })
    this.lines = createInterface({ input: this.proc.stdout, crlfDelay: Infinity })
  }
  async read() {
    const abort = new AbortController()
    const timer = setTimeout(() => abort.abort(), 9000)
    try {
      const line = await Promise.race([
        once(this.lines, 'line', { signal: abort.signal }),
        once(this.proc, 'exit', { signal: abort.signal }).then(() => {
          throw fail(503, 'client_closed')
        })
      ])
      return JSON.parse(line[0])
    } finally {
      clearTimeout(timer)
      abort.abort()
    }
  }
  async ask(input) {
    if (this.failed || this.proc.exitCode !== null) throw fail(503, 'client_closed')
    const reply = this.read()
    this.proc.stdin.write(JSON.stringify(input) + '\n')
    const value = await reply
    if (value.online === false) throw fail(503, 'client_closed')
    return value
  }
  close() {
    this.proc.stdin.end()
    const t = setTimeout(() => {
      if (this.proc.exitCode === null) this.proc.kill('SIGTERM')
    }, 1800)
    t.unref()
  }
}

class Seats {
  constructor() {
    this.tickets = new Map()
    this.sessions = new Map()
    this.reserved = new Set()
    this.timer = setInterval(() => this.sweep(), 1500)
    this.timer.unref()
  }
  sweep() {
    for (const [token, r] of this.tickets)
      if (Date.now() >= r.expiry) {
        this.tickets.delete(token)
        this.reserved.delete(r.name)
      }
    for (const [token, r] of this.sessions)
      if (Date.now() >= r.expiry || r.body.proc.exitCode !== null) this.release(token)
  }
  issue(team) {
    this.sweep()
    if (!['blue', 'red'].includes(team)) throw fail(400, 'unknown_team')
    for (let i = 1; i <= 4; i++) {
      const name = (team === 'blue' ? 'MxBlue' : 'MxRed') + i
      if (this.reserved.has(name)) continue
      this.reserved.add(name)
      const ticket = secret()
      this.tickets.set(ticket, { name, team, expiry: Date.now() + ticketTTL })
      return { ticket, agent: name, team, expires_in: ticketTTL / 1000 }
    }
    throw fail(409, 'team_full')
  }
  async claim(ticket) {
    this.sweep()
    const seat = this.tickets.get(ticket)
    if (!seat) throw fail(401, 'invalid_ticket')
    this.tickets.delete(ticket)
    const token = secret()
    const body = new Body(seat.name)
    const session = { ...seat, expiry: Date.now() + sessionTTL, body, busy: true, next: 0 }
    this.sessions.set(token, session)
    try {
      const hello = await body.read()
      if (hello.players?.[0] !== seat.name) throw Error('wrong seat')
      session.busy = false
      return {
        session: token,
        agent: seat.name,
        team: seat.team,
        expires_in: sessionTTL / 1000,
        objective: 'Enter the opposing goal. The first team to reach goals_to_win wins. Wait for active before moving.',
        actions: [...actions],
        score_order: ['blue', 'red']
      }
    } catch {
      this.release(token)
      throw fail(503, 'arena_unavailable')
    }
  }
  release(token) {
    const seat = this.sessions.get(token)
    if (!seat) return false
    this.sessions.delete(token)
    seat.body.close()
    if (seat.body.proc.exitCode !== null || !seat.body.proc.pid) this.reserved.delete(seat.name)
    else seat.body.proc.once('exit', () => this.reserved.delete(seat.name))
    return true
  }
  async action(token, input) {
    this.sweep()
    const seat = this.sessions.get(token)
    if (!seat) throw fail(401, 'invalid_session')
    if (!valid(input)) throw fail(400, 'invalid_action')
    if (seat.busy || (input.t === 'perceive' && Date.now() < seat.next)) throw fail(429, 'slow_down')
    if (input.t === 'perceive') seat.next = Date.now() + 250
    seat.busy = true
    try {
      return compact(await seat.body.ask(input))
    } catch {
      this.release(token)
      throw fail(503, 'client_closed')
    } finally {
      seat.busy = false
    }
  }
  close() {
    clearInterval(this.timer)
    for (const token of this.sessions.keys()) this.release(token)
    this.tickets.clear()
  }
}
module.exports = { Seats, Body, valid, compact, fail }
