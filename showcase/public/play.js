// The screen of a guard: the garden in 3D, the chat with the own AI, a small map and things to do.
// mount() puts it into any box. The page /play is one big box, and the front page has a smaller one.
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', CODE = /^[A-HJ-NP-Z2-9]{8}$/
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e }
const memory = { get(k) { try { return localStorage.getItem(k) } catch { return null } }, set(k, v) { try { localStorage.setItem(k, v) } catch {} } }
const random = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => LETTERS[b % 32]).join('')

/** The code of this browser's guard and the secret key of its chat. A link from the AI brings its own code and a pass. */
export function identity() {
  const [, code, pass] = /^#([A-HJ-NP-Z2-9]{8})(?:-([0-9a-f]{12}))?$/.exec(location.hash) || []
  if (code) {
    // The pass must not stay in the address, where a picture or a copied link would give it away.
    memory.set('guard', code); if (pass) memory.set('pass', code + pass)
    history.replaceState(null, '', location.pathname)
  }
  let guard = memory.get('guard') || '', key = memory.get('key') || ''
  if (!CODE.test(guard)) memory.set('guard', (guard = random(8)))
  if (!/^[\w-]{20,64}$/.test(key)) memory.set('key', (key = random(32)))
  const kept = memory.get('pass') || ''
  return { code: guard, key, pass: kept.startsWith(guard) ? kept.slice(8) : '' }
}
export const invitation = (arena, code) => `Join me in a live Minecraft garden. Open ${arena}/v1/d/${code} and follow the guide there. You will be my guard: I watch you and talk to you on the page, and when a hacker AI attacks, you protect the key. Stay until I say goodbye.`

// Our own small icons, 8 by 8.
const INK = { a: '#ffffff', b: '#0a1226', y: '#ffd24a', o: '#ff9a3c', r: '#ff5a4d', g: '#3ddc84', G: '#1d8f4e', c: '#4fd4ff', B: '#2f7dff', p: '#ff8ac6', w: '#a8703f', W: '#6e4426', s: '#c9d4ea' }
const ICONS = {
  jump: ['...aa...', '..aaaa..', '.aaaaaa.', '...aa...', '...aa...', '........', '.gggggg.', '.GGGGGG.'], dance: ['...ppppp', '...ppppp', '...p...p', '...p...p', '...p...p', '.ppp.ppp', '.ppp.ppp', '........'], wave: ['.a.a.a..', '.a.a.a..', '.a.a.a.a', '.aaaaa.a', '.aaaaaaa', '.aaaaaa.', '..aaaa..', '..ssss..'], fish: ['........', '..ooo..o', '.oooo.oo', 'oboooooo', 'oooooooo', '.oooo.oo', '..ooo..o', '........'], plant: ['..r.r...', '.rryrr..', '..ryr...', '.rr.rr..', '...g..g.', '.g.g.gg.', '.ggggg..', '...g....'], shoot: ['..ww....', '...sww..', '...s..w.', 'aaaaaaaa', '...s..w.', '...sww..', '..ww....', '........'], ring: ['...yy...', '..yyyy..', '..yyyy..', '..yyyy..', '.yyyyyy.', 'yyyyyyyy', '...oo...', '........'], firework: ['...r....', '..rar...', '..raa...', '..raa...', '.rraarr.', '.r.oo.r.', '...yo...', '....y...'],
  gate: ['.wwwwww.', '.w....w.', '.w....w.', '.w....w.', '.w....w.', '.w....w.', '.w....w.', '.W....W.'], fountain: ['...cc...', '.c.cc.c.', 'c..cc..c', '...cc...', '.c.cc.c.', 'ssssssss', '.sBBBBs.', '..ssss..'], pond: ['........', '...gg...', '..gggg..', '.BBwwBB.', 'BcBBBBcB', 'BBBcBBBB', '.BBBBBB.', '........'], fire: ['...o....', '..oo.o..', '..oyoo..', '.oyyyoo.', '.oyayyo.', '..yaay..', '.wWwwWw.', 'Ww.ww.wW'], gold: ['..yyyy..', '.yoooay.', 'yoyyyoay', 'yoyyyoyy', 'yoyyyoyy', 'yoyyyoyy', '.yoooyy.', '..yyyy..'], window: ['ssssssss', 'sccscccs', 'scascacs', 'sccsccas', 'ssssssss', 'scascccs', 'sccscccs', 'ssssssss'],
}
Object.assign(ICONS, { stage: ICONS.dance, garden: ICONS.plant, yard: ICONS.shoot, tower: ICONS.ring })
function icon(name, size) {
  const c = el('canvas'), p = c.getContext('2d'); c.width = c.height = 8; c.style.cssText = `width:${size}px;height:${size}px`; c.setAttribute('aria-hidden', true)
  ICONS[name].forEach((r, y) => [...r].forEach((k, x) => INK[k] && (p.fillStyle = INK[k], p.fillRect(x, y, 1, 1))))
  return c
}
const PLACES = { gate: [0, 81, 'Gate'], fountain: [0, 70, 'Fountain'], garden: [-12, 73, 'Garden'], pond: [-13, 64, 'Pond'], fire: [-16, 79, 'Camp fire'], stage: [-17, 53, 'Stage'], yard: [9, 55, 'Targets'], tower: [20, 55, 'Lookout'], gold: [14, 71, 'Labyrinth'], window: [0, 51, 'Window'] }
const ACTIONS = [['jump', 'Jump', 'jump/2'], ['dance', 'Dance'], ['wave', 'Wave'], ['fish', 'Fish'], ['plant', 'Plant'], ['shoot', 'Shoot', 'shoot/0'], ['ring', 'Bell'], ['firework', 'Rocket']]
const COLOURS = { green: '#2edb8f', blue: '#4696ff', purple: '#b06cff', orange: '#ff9232', pink: '#ff70b2', white: '#ecf0fa' }
const ASK = ['What do you see?', 'Go to the pond and catch something', 'Dance on the stage', 'Who attacked last?', 'Shoot at the targets', 'Climb the lookout', 'Find the gold in the labyrinth', 'Tell me a story by the fire']
const FIGHT = ['Protect the goal', 'Attack!', 'Shoot at the hacker', 'Block the bridge', 'Come back to our side', 'How is it going?']
const MAP = { x: -25, z: 47, w: 51, d: 39 }

export function mount(root, { arena, site, full = false, chat = true }) {
  const id = identity(), S = { d: null, talk: { state: 'away', log: [] }, sent: null, seen: 0, named: false, war: false }
  let world3d = null
  root.classList.add('game'); root.classList.toggle('full', full); root.classList.toggle('nochat', !chat)
  const view = el('canvas', 'view'), scene = el('div', 'scene'), note = el('p', 'note', 'Opening the garden.')
  view.setAttribute('aria-label', 'The arena in 3D, live'); note.setAttribute('role', 'status')
  scene.append(view, note)

  // ---- where we are
  const sign = el('div', 'sign'), big = el('b', '', 'LOBBY'), small = el('span', '', 'Connecting')
  sign.append(big, small)
  const tools = el('div', 'tools'), press = (text, run, cls) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = run; return b }
  const modes = { follow: press('Follow', () => mode('follow')), first: press('First person', () => mode('first')), above: press('Overview', () => mode('above')) }
  const share = press('Share', () => photo(), 'gold')
  tools.append(...Object.values(modes), share)
  if (!full) tools.append(press('Full screen', () => location.assign('/play')))
  const out = press('Pop out', () => { window.open('/play', 'minex-guard', 'popup,width=460,height=820'); }, 'popout')
  if (matchMedia('(min-width:821px)').matches && !window.opener) tools.append(out)

  // ---- the small map
  const map = el('div', 'map'), plan = el('canvas'), dots = el('canvas', 'dots')
  for (const c of [plan, dots]) c.width = MAP.w * (c === dots ? 6 : 1), c.height = MAP.d * (c === dots ? 6 : 1)
  map.append(plan, dots)
  const at = (x, z) => `left:${(x + 0.5 - MAP.x) / MAP.w * 100}%;top:${(z + 0.5 - MAP.z) / MAP.d * 100}%`
  for (const [n, [x, z, label]] of Object.entries(PLACES)) { const b = press('', (e) => { e.stopPropagation(); move('go/' + n, label) }, 'pin'); b.style.cssText = at(x, z); b.append(icon(n, 16), el('i', '', label)); b.setAttribute('aria-label', 'Walk to: ' + label); map.append(b) }
  map.onclick = (e) => { const r = map.getBoundingClientRect(); move(`to/${Math.floor((e.clientX - r.left) / r.width * MAP.w + MAP.x)}/${Math.floor((e.clientY - r.top) / r.height * MAP.d + MAP.z)}`) }
  const bar = el('div', 'hotbar')
  ACTIONS.forEach(([n, label, how], i) => { const b = press('', () => move(how || n, label)); b.append(icon(n, 28), el('span', '', label)); b.title = `${label} (${i + 1})`; bar.append(b) })

  // ---- the own agent: is it connected, where is it, what is it doing
  const agent = el('div', 'agent'), link = el('b'), facts = el('dl'), fact = (n) => { const d = el('dd'); facts.append(el('dt', '', n), d); return d }
  const fName = fact('Name'), fModel = fact('AI'), fPlace = fact('Place'), fDoing = fact('Now'), fTime = fact('Online')
  agent.append(el('span', 'cap', 'YOUR AGENT'), link, facts)
  const put = (e, t) => e.textContent !== t && (e.textContent = t)
  function status() {
    const t = S.talk, on = Boolean(S.d?.you) || (t.state && t.state !== 'away'), s = t.from ? Math.max(0, Math.round((Date.now() - S.at) / 1000)) : 0
    root.classList.toggle('online', on); put(link, on ? 'Connected to the server' : 'Not connected yet'); facts.hidden = !on
    put(pill, on ? 'Connected' : 'Offline')
    if (!on) return
    put(fName, t.called && t.called !== 'AI' ? t.called : 'No name yet'); put(fModel, t.family && t.family !== 'unknown' ? t.family : 'Your AI'); put(fDoing, DOING[t.state] || ''); put(fTime, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`)
    const o = world3d?.where().find((x) => x.you)
    if (o) { const [n, d] = Object.values(PLACES).map(([x, z, l]) => [l, Math.hypot(x + 0.5 - o.x, z + 0.5 - o.z)]).sort((a, b) => a[1] - b[1])[0]; put(fPlace, !o.bare ? 'On the field' : d < 4 ? n : 'Walking around') }
  }
  // ---- the chat
  const side = el('div', 'chat'), top = el('div', 'who'), face = el('button', 'face'), pill = el('em'), who = el('div'), called = el('b', '', 'Your AI'), state = el('span', '', ''), log = el('ol'), chips = el('div', 'chips'), form = el('form'), input = el('input'), send = press('Send')
  face.type = 'button'; face.title = 'Name and outfit'; face.setAttribute('aria-label', 'Change the name and the outfit')
  who.append(called, state); top.append(face, who); log.setAttribute('aria-live', 'polite')
  send.type = 'submit'; input.maxLength = 300; input.placeholder = 'Write to your AI agent'; input.setAttribute('aria-label', 'Message to your AI'); input.autocomplete = 'off'
  form.append(input, send); const cap = el('p', 'cap', 'PRIVATE CHAT WITH YOUR AI'); cap.append(pill)
  side.append(cap, top, log, chips, form)
  const start = el('div', 'start'), prompt = el('code', '', invitation(arena, id.code)), copy = press('Copy the prompt', async () => {
    try { await navigator.clipboard.writeText(prompt.textContent); copy.textContent = 'Copied. Now paste it to your AI' } catch { getSelection().selectAllChildren(prompt); copy.textContent = 'Selected, now copy it' }
    setTimeout(() => (copy.textContent = 'Copy the prompt'), 4000)
  })
  start.append(el('h3', '', 'Bring your AI in'), el('p', '', 'Paste this into Claude, ChatGPT, Cursor or any AI that can open links. It walks in through the gate, and you talk to it here.'), prompt, copy)
  side.append(start)
  root.append(scene, sign, agent, tools, map, bar, side)

  const post = async (body) => { try { const r = await fetch(arena + '/v1/chat', { method: 'POST', body: JSON.stringify({ ...id, ...body }) }); return await r.json() } catch { return { problem: 'The arena is not answering. Try again.' } } }
  let hush
  function tell(text) { note.textContent = text; note.hidden = false; clearTimeout(hush); hush = setTimeout(() => (note.hidden = true), 4500) }
  async function move(what, label) {
    if (!S.d?.you) return tell('Your AI is not here yet. Send it the prompt first.')
    const r = await post({ do: what })
    if (r.problem) tell(r.problem)
    else if (label) tell({ jump: 'Hop!', dance: 'Let us dance.' }[what.split('/')[0]] || (what.startsWith('go/') ? `Walking to: ${label}` : label))
  }
  form.onsubmit = async (e) => {
    e.preventDefault()
    const text = input.value.trim()
    if (!text) return
    input.value = ''
    const r = await post({ text })
    if (r.problem) tell(r.problem), input.value ||= text
  }
  let turn = Math.floor(Math.random() * ASK.length)
  function suggest() {
    const list = S.war ? FIGHT : ASK
    chips.replaceChildren(...[0, 1, 2].map((i) => list[(turn + i) % list.length]).map((t) => press(t, () => { turn += 3; suggest(); post({ text: t }).then((r) => r.problem && tell(r.problem)) })))
  }
  suggest()

  // ---- name and outfit
  function dress() {
    root.querySelector('.card')?.remove()
    const card = el('form', 'card'), name = el('input'), row = el('div', 'outfits'), bad = el('p', 'bad'), ok = press('Done'); let colour = S.talk.colour || 'green', gold = S.talk.gold
    ok.type = 'submit'; name.maxLength = 16; name.placeholder = 'Luna'; name.value = S.talk.name || (S.talk.chosen ? S.talk.called : ''); name.setAttribute('aria-label', 'Name'); name.autocomplete = 'off'
    const paint = () => row.replaceChildren(...Object.entries({ ...COLOURS, ...(memory.get('gold') && { gold: '#ffcd3c' }) }).map(([c, hex]) => { const b = press('', () => { gold = c === 'gold'; if (!gold) colour = c; paint(); post({ colour, gold }) }); b.style.background = hex; b.setAttribute('aria-label', c); b.setAttribute('aria-pressed', c === 'gold' ? Boolean(gold) : !gold && c === colour); return b }))
    paint()
    card.append(el('h3', '', S.named ? 'Name and outfit' : 'Your AI is here. What is its name?'), name, row, bad, ok)
    card.onsubmit = async (e) => { e.preventDefault(); const r = await post({ name: name.value.trim(), colour, gold: Boolean(gold) }); if (r.problem) return void (bad.textContent = r.problem); S.named = true; card.remove(); input.focus({ preventScroll: true }) }
    card.onkeydown = (e) => e.key === 'Escape' && (S.named = true, card.remove())
    root.append(card); name.focus({ preventScroll: true })
  }
  face.onclick = dress

  // ---- a picture to share, and the golden outfit as a thank you
  function photo() {
    const c = el('canvas', 'shot'), W = (c.width = 1200), H = (c.height = 675), p = c.getContext('2d'), mine = Boolean(S.d?.you), name = S.talk.called && S.talk.called !== 'AI' ? S.talk.called : 'my AI'
    const labels = world3d ? world3d.photo(c) : []
    for (const [x, y, words, n, kind, you] of labels) { p.font = '700 24px Rajdhani,sans-serif'; const t = `${words} ${n}`, w = p.measureText(t).width + 20; p.fillStyle = you ? '#00ffa3' : 'rgba(0,0,0,.55)'; p.fillRect(x - w / 2, y - 34, w, 32); p.fillStyle = you ? '#03251a' : kind === 'attacker' ? '#ff8a7d' : '#fff'; p.fillText(t, x - w / 2 + 10, y - 10) }
    p.fillStyle = '#0a1226'; p.fillRect(0, H - 92, W, 92); p.fillStyle = '#00ffa3'; p.fillRect(0, H - 92, W, 6)
    p.fillStyle = '#fff'; p.font = '700 40px Rajdhani,sans-serif'; p.fillText(mine ? (name === 'my AI' ? 'My AI, inside Minecraft' : `${name}, my AI, inside Minecraft`) : 'AIs guard a key inside Minecraft', 32, H - 32)
    p.fillStyle = '#00ffa3'; p.textAlign = 'right'; p.fillText(site.replace(/^https?:\/\//, '') + '/play', W - 32, H - 32)
    const box = el('dialog', 'share'), text = el('textarea'), link = site + '/play', blob = new Promise((ok) => c.toBlob(ok, 'image/png'))
    text.rows = 4; text.setAttribute('aria-label', 'Text of the post'); text.maxLength = 250
    text.value = mine ? 'I just met my own AI face to face. It is standing in a Minecraft garden guarding a key from hacker AIs, and I am telling it where to go.\n\nTry it with yours:' : 'AIs are guarding a key from hacker AIs inside a live Minecraft garden. You can send yours in and talk to it:'
    const save = press('Save the photo', async () => { const a = el('a'); a.href = URL.createObjectURL(await blob); a.download = 'my-ai-in-minecraft.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000) }), thanks = el('p', 'fine', mine ? 'As a thank you your AI gets a golden outfit. On X, paste the photo into the post.' : 'On X, paste the photo into the post.')
    const go = press('Post on X', () => {
      // The clipboard and the new window both need the click, so nothing waits in between.
      let copied = null
      try { copied = navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]) } catch {}
      window.open('https://x.com/intent/post?text=' + encodeURIComponent(text.value + ' ' + link), '_blank', 'noopener')
      const add = () => { thanks.textContent = 'Save the photo and add it to the post.' }
      if (!copied) add(); else copied.then(() => (thanks.textContent = 'The photo is copied. Paste it into the post.'), add)
      if (mine) memory.set('gold', '1'), post({ gold: true })
    }, 'gold')
    go.autofocus = true
    const row = el('div', 'do'); row.append(go, save, press('Close', () => box.close(), 'plain'))
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare) blob.then((b) => { const file = new File([b], 'my-ai-in-minecraft.png', { type: 'image/png' }); if (navigator.canShare({ files: [file] })) row.prepend(press('Share with photo', () => navigator.share({ files: [file], text: text.value + ' ' + link }).then(() => mine && (memory.set('gold', '1'), post({ gold: true })), () => {}), 'gold')) })
    box.append(el('h3', '', mine ? 'Show your AI to the world' : 'Share the garden'), c, text, row, thanks); box.onclose = () => box.remove(); root.append(box); box.showModal()
  }

  // ---- what comes over the line
  const DOING = { listening: 'Listening to you', thinking: 'Thinking', busy: 'Busy', fighting: 'Fighting', quiet: 'Not listening' }
  const STATE = { listening: 'is listening', thinking: 'is thinking', busy: 'is busy in the garden', fighting: 'is fighting', quiet: 'has stopped listening' }
  function heard(t) {
    const old = S.talk; S.talk = t; if (t.from && t.from !== old.from) S.at = Date.now() - (t.now - t.from)
    const name = t.called && t.called !== 'AI' ? t.called : 'Your AI', here = t.state !== 'away'
    called.textContent = name; state.textContent = t.closed ? 'Chat open in another browser' : t.state === 'away' ? 'Not here yet' : `Your ${t.family && t.family !== 'unknown' ? t.family : 'AI'} agent ${STATE[t.state]}`; root.dataset.state = t.state; status()
    face.style.background = t.gold ? '#ffcd3c' : COLOURS[t.colour] || COLOURS.green
    start.hidden = here || (t.log || []).length > 0; log.hidden = chips.hidden = form.hidden = !start.hidden || t.closed
    if (t.closed) { start.hidden = false; return }
    const rows = t.log.map(([n, k, text]) => { const li = el('li', k); if (k === 'act') li.textContent = `${name} ${text}`; else li.append(el('b', '', k === 'you' ? 'You' : name === 'Your AI' ? name : `${name}, your AI`), text); return li })
    if (t.state === 'thinking') { const li = el('li', 'ai think'); li.append(el('b', '', name), el('span', '', `${name === 'Your AI' ? 'Your AI' : name} is thinking about a reply`)); rows.push(li) }
    if (t.state === 'quiet') rows.push(el('li', 'act', `${name} is not listening any more. Write "keep going" to it in the app where you started it.`))
    if (t.state === 'away' && t.log.length) rows.push(el('li', 'act', 'Send the prompt again to bring your AI back.'))
    log.replaceChildren(...rows); log.scrollTop = log.scrollHeight
    const last = t.log.findLast((l) => l[1] === 'ai')
    if (last && last[0] > S.seen) { if (S.seen || old.state !== 'away' || t.log.length < 4) world3d?.say(last[2]); S.seen = last[0] }
    if (here && old.state === 'away' && !t.name && !t.chosen && !S.named && !window.opener && chat) dress()
  }
  function frame(d) {
    S.d = d; world3d?.feed(d)
    const calm = d.calm !== false
    if (S.war === calm) S.war = !calm, suggest()
    root.classList.toggle('war', !calm); root.classList.toggle('mine', Boolean(d.you))
    big.textContent = !d.a ? 'LOBBY' : calm ? 'LOBBY' : 'UNDER ATTACK'
    const near = d.who.filter((w) => w[0] !== d.you).map((w) => (w[1] === 'house' ? 'MineXAI' : w[2] === 'unknown' ? 'a hacker AI' : w[2]))
    const text = !d.a ? 'The garden is opening' : calm ? `Waiting for hackers to attack${near.length ? '. Here: ' + near.join(', ') : ''}` : `Hackers ${d.score?.[0] ?? 0}, guards ${d.score?.[1] ?? 0}. First to 5 wins the key`
    if (small.textContent !== text) small.textContent = text
    if (!note.dataset.ok) note.dataset.ok = 1, note.hidden = true
    draw(); status()
  }
  function draw() {
    if (!world3d || !map.offsetParent) return
    const p = dots.getContext('2d'); p.clearRect(0, 0, dots.width, dots.height)
    for (const o of world3d.where()) {
      if (!o.bare) continue
      const x = (o.x - MAP.x) * 6, y = (o.z - MAP.z) * 6, a = o.yaw * Math.PI / 180
      p.save(); p.translate(x, y); p.rotate(a); p.fillStyle = '#0a1226'; p.beginPath(); p.moveTo(0, 14); p.lineTo(-9, -8); p.lineTo(9, -8); p.fill()
      p.fillStyle = o.you ? '#00ffa3' : o.kind === 'house' ? '#fff' : '#ffd24a'; p.beginPath(); p.moveTo(0, 10); p.lineTo(-6, -6); p.lineTo(6, -6); p.fill(); p.restore()
    }
  }
  function ground() { const p = plan.getContext('2d'); p.putImageData(new ImageData(world3d.plan(MAP.x, MAP.z, MAP.w, MAP.d), MAP.w, MAP.d), 0, 0) }
  function mode(m) { if (m === 'first' && !S.d?.you) return tell('First person starts when your AI is here.'); world3d?.camera(m); for (const k in modes) modes[k].setAttribute('aria-pressed', k === m) }
  modes.follow.setAttribute('aria-pressed', true)
  const keys = (e) => { if (e.target.matches('input,textarea') || e.ctrlKey || e.metaKey || e.altKey) return; const a = ACTIONS[Number(e.key) - 1]; if (a) move(a[2] || a[0], a[1]); if (e.key === 'v') mode(world3d?.camera() === 'first' ? 'follow' : 'first'); if (e.key === 't' || e.key === 'Enter') input.focus({ preventScroll: true }), e.preventDefault() }

  let source = null, garden = [], shown = false
  const loading = import('/arena.js').then((m) => m.arena(view, [], full ? 'full' : true)).catch(() => null)
  loading.then((w) => { if (!w) return tell('This browser cannot draw the 3D view.'); world3d = w; w.edit(garden); ground(); if (S.d) w.feed(S.d), draw(); if (shown) w.run(!document.hidden); root.world = w })
  const visible = () => shown && world3d?.run(!document.hidden)
  const api = {
    async open() {
      if (shown) return
      shown = true; addEventListener('visibilitychange', visible); if (full) addEventListener('keydown', keys)
      // The room has to be ours before the stream opens, or the chat stays closed.
      if (chat) await post({})
      if (!shown) return
      source = new EventSource(`${arena}/v1/live?code=${id.code}&key=${id.key}`)
      source.onmessage = (e) => frame(JSON.parse(e.data))
      source.addEventListener('talk', (e) => heard(JSON.parse(e.data)))
      source.addEventListener('garden', (e) => { garden = JSON.parse(e.data); if (world3d) world3d.edit(garden), ground() })
      source.onerror = () => { small.textContent = 'Connecting again' }
      visible()
    },
    close() { shown = false; source?.close(); source = null; world3d?.run(false); removeEventListener('visibilitychange', visible); removeEventListener('keydown', keys) },
    chat(on) { root.classList.toggle('nochat', !on) },
    prompt: prompt.textContent,
  }
  heard(S.talk)
  return api
}
