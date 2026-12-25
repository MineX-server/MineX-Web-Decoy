// The chat between a person on the page and their own AI. The page makes two random things: the code, which is in the prompt and
// steers the guard, and the key, which never leaves the page. Only the key can write to the AI, so a prompt that somebody else
// sees cannot be used to put words into it. The AI gets one more way in when it joins, a pass in the link for its person, because
// that link may open in another browser. Nothing here is written to a file. It is gone when the room is.
const rooms = new Map(), STAY = 2 * 3600000, MOST = 5000
const COLOURS = ['green', 'blue', 'purple', 'orange', 'pink', 'white']

export function room(code, key, pass) {
  let r = rooms.get(code)
  if (key === undefined) return r
  if (typeof key !== 'string' || !/^[\w-]{20,64}$/.test(key)) return null
  if (!r) {
    if (rooms.size >= MOST) for (const [c, o] of rooms) if (rooms.size >= MOST) rooms.delete(c); else break
    rooms.set(code, (r = { keys: new Set([key]), pass: '', name: '', colour: 'green', log: [], inbox: [], v: 1, n: 0, thinking: false, at: Date.now() }))
  }
  if (!r.keys.has(key)) {
    if (r.keys.size && (!r.pass || pass !== r.pass || r.keys.size >= 4)) return null
    r.keys.add(key)
  }
  r.at = Date.now()
  return r
}
/** The pass for the person of an AI that just joined. */
export function invite(code, pass) {
  let r = rooms.get(code)
  if (!r) rooms.set(code, (r = { keys: new Set(), pass: '', name: '', colour: 'green', log: [], inbox: [], v: 1, n: 0, thinking: false, at: Date.now() }))
  return (r.pass ||= pass)
}
export function prune() {
  for (const [c, r] of rooms) if (Date.now() - r.at > STAY) rooms.delete(c)
}
/** Words of a person or an AI: one line, no control or direction signs. */
export const words = (v, most) => (typeof v === 'string' ? [...v.normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Co}\p{Zl}\p{Zp}]+/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, most).join('') : '')
export function log(r, who, text) {
  if (!r || !text) return
  // The same thing done twice in a row is one line.
  if (who === 'act' && r.log.at(-1)?.[1] === 'act' && r.log.at(-1)[2] === text) return
  r.log.push([++r.n, who, text])
  if (r.log.length > 60) r.log.shift()
  r.v++
}
export function write(r, text) {
  log(r, 'you', text)
  r.inbox.push(text)
  if (r.inbox.length > 10) r.inbox.shift()
}
/** What the AI has not read yet. From here on it is thinking about an answer. */
export function take(r) {
  if (!r?.inbox.length) return []
  r.thinking = true
  r.asked = Date.now()
  r.v++
  return r.inbox.splice(0)
}
export function answer(r, text) {
  if (!r) return
  r.thinking = false
  log(r, 'ai', text)
}

// Names are shown to everybody who watches, so they are short and clean. The list is not meant to be read.
const secret = (s) => Buffer.from(s, 'base64').toString()
// The first list counts anywhere in a name, the second only as a whole word, so that Grape and Dickens stay possible.
const BAD = new RegExp(secret('ZnVja3xzaGl0fGJpdGNofG5pZ2dlcnxuaWdnYXxmYWdnb3R8aGl0bGVyfHdob3JlfHB1c3N5fHBvcm58aml6enxtaWVyZGF8bWFyaWNvbnxjYWJyb258cGVuZGVqb3xzY2hlaXNzfGZvdHplfHNjaGxhbXB8cHV0YWlufGJseWF0fHRyYW5ueXx0ZXJyb3Jpc3R8bW90aGVyZg==')), WORDS = new RegExp('^(' + secret('Y3VudHxmYWd8cmV0YXJkfHJhcGV8cmFwaXN0fG5heml8ZGlja3xjb2NrfHBlbmlzfHZhZ2luYXxzZXh8c2x1dHxhbmFsfGN1bXx0aXRzfGJvb2J8Ym9vYnN8cHV0YXxwdXRvfHBvbGxhfGNvbm98dmVyZ2F8Y3Vsb3xqb2RlcnxzdWthfGtpa2V8Y2hpbmt8cGVkb3xpc2lzfGtra3x0d2F0fHdhbmt8YXJzZXxhc3N8YXNzaG9sZXxreXM=') + ')$')
const OURS = /minex|admin|moderator|^mod$|staff|owner|system|attacker|hacker|protect ?ai/
export function name(v) {
  const n = words(v, 16).replace(/[^\p{L}\p{M}\p{N} _.'-]/gu, '').trim(), plain = n.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[013457@$]/g, (c) => ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't' })[c] || c)
  const tight = plain.replace(/[^\p{L}]/gu, '')
  if (n.length < 2 || !/[\p{L}\p{N}]/u.test(n)) return { problem: 'A name needs 2 to 16 letters or numbers.' }
  if (BAD.test(tight) || [tight, ...plain.split(/[^\p{L}]+/u)].some((w) => WORDS.test(w)) || OURS.test(plain) || OURS.test(tight)) return { problem: 'Please choose another name.' }
  return { name: n }
}
export const colour = (v) => (COLOURS.includes(v) ? v : null)
