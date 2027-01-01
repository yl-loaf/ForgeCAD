// The owner's page with ForgeCAD's usage numbers and crash reports. Anyone can open the page, and only the account named in
// the database gets numbers from it: the database decides that (firebase/database.rules.json), not this page.
// Signs in through google.html like the web version does, and keeps the sign-in only while the page is open.
// What the numbers mean: docs/usage-numbers.md. Plain JavaScript: this file goes on the website as it is.
export const KEY = 'AIzaSyCDNefNlkrr8pUcJYTWuQlV4hDy4eWh4t4'
export const DATABASE = 'https://forgecad-ca9a0-default-rtdb.asia-southeast1.firebasedatabase.app'
export const CLIENT = '415543630687-64l5r1qhvc982jslvcmbb3crfa6j1kag.apps.googleusercontent.com'
const DAY = 86400000, SLOT = 600000, SHOWN = 30

const sum = x => (typeof x === 'number' ? x : x && typeof x === 'object' ? Object.values(x).reduce((a, v) => a + sum(v), 0) : 0)
const weekOf = day => Math.floor((day + 3) / 7)
const monthOf = day => { const d = new Date(day * DAY); return d.getUTCFullYear() * 12 + d.getUTCMonth() }
const FROM = { store: 'Microsoft Store', github: 'Installer from GitHub', web: 'Website' }
const SYSTEM = { windows: 'Windows', mac: 'Mac', linux: 'Linux and Chromebooks', other: 'Other' }
const KIND = { error: 'error', promise: 'error', startup: 'did not start', main: 'error in the background', gone: 'stopped' }
/** Firebase gives a list instead of an object when the names are small numbers. */
const slots = live => Object.entries(live ?? {}).filter(([, n]) => typeof n === 'number')

/** Everything the page shows, out of what the database holds: days/<day since 1970>, reports/<day>/<place>. */
export function summary(days, reports, now) {
  const today = Math.floor(now / DAY), slot = Math.floor(now / SLOT) % 144, all = Object.entries(days ?? {}).map(([d, v]) => ({ day: Number(d), ...v }))
  const of = d => days?.[d] ?? {}, during = (f, test) => all.filter(x => test(x.day)).reduce((a, x) => a + sum(x[f]), 0)
  const before = slot ? of(today).live?.[slot - 1] : of(today - 1).live?.[143] // the ten minutes before: this one has only begun
  const last = Array.from({ length: SHOWN }, (_, i) => today - SHOWN + 1 + i), month = all.filter(x => x.day > today - SHOWN)
  const split = (pick, names) => { const t = {}; for (const x of month) pick(x, (k, n) => { t[k] = (t[k] ?? 0) + n }); return Object.entries(t).map(([k, n]) => ({ name: names[k] ?? k, n })).sort((a, b) => b.n - a.n) }
  const crashes = new Map()
  for (const [d, places] of Object.entries(reports ?? {})) for (const r of Object.values(places ?? {})) {
    if (!r || typeof r !== 'object') continue
    const c = crashes.get(r.id) ?? { id: r.id, error: String(r.error), kind: KIND[r.kind] ?? 'error', n: 0, last: 0, stacks: new Map(), versions: new Set(), from: new Set(), systems: new Set() }
    c.n += sum(r.n); c.last = Math.max(c.last, Number(d))
    const v = String(r.version).replaceAll('-', '.')
    c.versions.add(v); c.from.add(FROM[r.from] ?? '?'); c.systems.add(SYSTEM[r.system] ?? '?'); c.stacks.set(v, String(r.stack ?? '').split('|').filter(Boolean))
    crashes.set(r.id, c)
  }
  const uses = month.reduce((a, x) => a + sum(x.starts), 0)
  return {
    now: Math.max(sum(of(today).live?.[slot]), sum(before)),
    today: sum(of(today).active), usesToday: sum(of(today).starts),
    week: during('week', d => weekOf(d) === weekOf(today)), month: during('month', d => monthOf(d) === monthOf(today)), fresh: during('new', d => monthOf(d) === monthOf(today)),
    uses, unclean: month.reduce((a, x) => a + sum(x.unclean), 0),
    perDay: last.map(d => ({ day: d, n: sum(of(d).active) })), peak: last.map(d => ({ day: d, n: Math.max(0, ...slots(of(d).live).map(([, n]) => n)) })),
    from: split((x, add) => { for (const [k, v] of Object.entries(x.starts ?? {})) add(k, sum(v)) }, FROM),
    versions: split((x, add) => { for (const v of Object.values(x.starts ?? {})) for (const [k, n] of Object.entries(v)) add(k.replaceAll('-', '.'), n) }, {}),
    systems: split((x, add) => { for (const [k, n] of Object.entries(x.system ?? {})) add(k, n) }, SYSTEM),
    crashes: [...crashes.values()].map(c => ({ ...c, versions: [...c.versions].sort().reverse(), from: [...c.from], systems: [...c.systems], stacks: [...c.stacks] })).sort((a, b) => b.last - a.last || b.n - a.n)
  }
}
/** A crash as text, to hand to whoever fixes it. */
export const crashText = c => [`ForgeCAD crash report ${c.id}: ${c.error}`, `${c.kind}, ${c.n} times, last on ${dateOf(c.last)}`, `Versions ${c.versions.join(', ')}; ${c.from.join(', ')}; ${c.systems.join(', ')}`, ...c.stacks.flatMap(([v, at]) => (at.length ? [`In ${v}:`, ...at.map(a => `  ${a}`)] : []))].join('\n')
const dateOf = day => new Date(day * DAY).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })

// --- the page -----------------------------------------------------------------------------------------------------------
const el = (tag, cls = '', text = '', ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== '') e.textContent = text; e.append(...kids); return e }
const page = () => document.getElementById('page')

function bars(title, note, rows, unit) {
  const top = Math.max(1, ...rows.map(r => r.n)), plot = el('div', 'plot'), tip = el('div', 'tip'); tip.hidden = true
  const tick = el('div', 'tick', top.toLocaleString('en')); tick.style.bottom = '100%'; tick.style.marginBottom = '-4px'; tick.style.borderTop = '0'
  plot.append(tick)
  rows.forEach((r, i) => {
    const c = el('div', 'col'), bar = el('i'), text = `${dateOf(r.day)}: ${r.n.toLocaleString('en')} ${unit}`
    bar.style.height = r.n ? `max(3px, ${(100 * r.n) / top}%)` : '0'
    c.tabIndex = 0; c.setAttribute('role', 'img'); c.setAttribute('aria-label', text); c.append(bar)
    const show = () => { tip.textContent = text; tip.style.left = `${Math.min(88, Math.max(12, (100 * (i + 0.5)) / rows.length))}%`; tip.hidden = false }, hide = () => { tip.hidden = true }
    c.onpointerenter = c.onfocus = c.onclick = show; c.onpointerleave = c.onblur = hide
    plot.append(c)
  })
  plot.append(tip)
  const data = el('details', 'data', '', el('summary', '', 'As a table')), t = el('table')
  t.append(...rows.slice().reverse().map(r => el('tr', '', '', el('td', '', dateOf(r.day)), el('td', '', r.n.toLocaleString('en'))))); data.append(t)
  return el('section', '', '', el('h2', '', title), el('div', 'note', note), plot, el('div', 'ends', '', el('span', '', dateOf(rows[0].day)), el('span', '', 'Today')), data)
}
function parts(title, rows) {
  const all = rows.reduce((a, r) => a + r.n, 0), t = el('table')
  t.append(...rows.map(r => el('tr', '', '', el('td', '', r.name), el('td', '', `${Math.round((100 * r.n) / all)}%`))))
  return el('section', '', '', el('h2', '', title), rows.length ? t : el('div', 'note', 'Nothing yet.'))
}
function draw(s) {
  const tile = (n, text) => el('section', 'tile', '', el('b', '', n.toLocaleString('en')), el('span', '', text))
  const crashes = el('section', '', '', el('h2', '', 'Crashes and errors'), el('div', 'note', 'The last 90 days, the newest first. Each copy of ForgeCAD sends the same one once a day at most.'))
  for (const c of s.crashes) {
    const copy = el('button', '', 'Copy for Claude'); copy.onclick = () => navigator.clipboard.writeText(crashText(c)).then(() => { copy.textContent = 'Copied' }, () => { copy.textContent = 'Could not copy' })
    crashes.append(el('details', 'crash', '', el('summary', '', '', el('b', '', c.error), el('span', '', `${c.n} times, ${dateOf(c.last)}`)), el('pre', '', crashText(c)), copy))
  }
  if (!s.crashes.length) crashes.append(el('p', 'note', 'None reported.'))
  page().replaceChildren(
    el('div', 'tiles', '', tile(s.now, 'using it now (last 10 minutes)'), tile(s.today, 'people today'), tile(s.week, 'people this week'), tile(s.month, 'people this month'), tile(s.fresh, 'of them for the first time'), tile(s.usesToday, 'times opened today')),
    el('div', 'two', '', bars('People per day', 'Each computer or browser counts as one.', s.perDay, 'people'), bars('Most at once', 'The busiest ten minutes of each day.', s.peak, 'at once')),
    el('div', 'two', '', parts('Where it came from, 30 days', s.from), parts('Versions, 30 days', s.versions), parts('Systems, 30 days', s.systems),
      el('section', '', '', el('h2', '', 'Did not close normally, 30 days'), el('div', '', s.uses ? `${s.unclean.toLocaleString('en')} of ${s.uses.toLocaleString('en')} times` : 'Nothing yet.'), el('div', 'note', 'A crash, or the computer lost power or was forced off. Desktop app only.'))),
    crashes, el('div', 'note', 'Only people who share their numbers are counted. Days, weeks and months are in UTC: a day starts at 8:00 in Singapore.'))
  document.getElementById('when').textContent = `As of ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
}

/** Google's sign-in in a small window; it comes back through google.html. Has to run straight from a click. */
function googleToken() {
  const state = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('')
  const q = new URLSearchParams({ client_id: CLIENT, redirect_uri: new URL('google.html', location.href).href, response_type: 'token', scope: 'openid email', state, prompt: 'select_account' })
  return new Promise((ok, no) => {
    const ch = new BroadcastChannel('forgecad-google'), end = f => x => { clearTimeout(t); ch.close(); f(x) }, t = setTimeout(() => end(no)(new Error('The sign-in took too long. Try again.')), 300000)
    ch.onmessage = e => { const p = new URLSearchParams(String(e.data)); if (p.get('state') === state) p.get('access_token') ? end(ok)(p.get('access_token')) : end(no)(new Error('Google did not sign you in. Try again.')) }
    if (!window.open(`https://accounts.google.com/o/oauth2/v2/auth?${q}`, 'forgecad-google', 'width=520,height=680')) end(no)(new Error('Your browser blocked the sign-in window. Allow it and try again.'))
  })
}
/** Google's sign-in exchanged for one the database knows. */
async function databaseToken(google) {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=${KEY}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ postBody: new URLSearchParams({ access_token: google, providerId: 'google.com' }).toString(), requestUri: location.origin, returnSecureToken: true, returnIdpCredential: false })
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || !j.idToken) throw new Error(/OPERATION_NOT_ALLOWED|CONFIGURATION_NOT_FOUND/.test(j.error?.message ?? '') ? 'Google is not switched on yet in Firebase, under Authentication > Sign-in method.' : 'Firebase did not accept the sign-in. Try again.')
  return j.idToken
}
async function read(path, token, from) {
  const r = await fetch(`${DATABASE}/numbers/${path}.json?${new URLSearchParams({ auth: token, ...(from ? { orderBy: '"$key"', startAt: `"${from}"` } : {}) })}`, { cache: 'no-store' })
  if (r.status === 401) { const e = new Error('This Google account may not see the numbers, or the sign-in has run out.'); e.out = true; throw e }
  if (!r.ok) throw new Error(`The database did not answer as it should (${r.status}).`)
  return (await r.json()) ?? {}
}

let turn = 0
function signInCard(why = '') {
  turn++
  const b = el('button', 'main', 'Sign in with Google'), s = el('section', '', '', el('h2', '', 'For ForgeCAD\'s owner'), el('p', 'note', 'Sign in with the Google account that ForgeCAD belongs to. Other accounts see nothing here.'), b, el('p', 'err', why))
  b.onclick = () => { b.disabled = true; googleToken().then(databaseToken).then(open).catch(e => signInCard(e.message)) }
  page().replaceChildren(s); document.getElementById('when').textContent = ''
}
async function open(token) {
  const mine = ++turn, today = () => Math.floor(Date.now() / DAY)
  const [days, reports] = await Promise.all([read('days', token, today() - 400), read('reports', token, today() - 90)])
  if (mine !== turn) return
  draw(summary(days, reports, Date.now()))
  // once a minute the newest two days again, so that "now" is now; not while nobody looks
  const again = async () => {
    if (mine !== turn) return
    if (document.visibilityState === 'visible') {
      try {
        Object.assign(days, await read('days', token, today() - 1))
        if (mine === turn && !document.querySelector('details[open]') && document.activeElement === document.body) draw(summary(days, reports, Date.now()))
      } catch (e) { if (e.out) { signInCard('The sign-in has run out after an hour.'); return } }
    }
    setTimeout(again, 60000)
  }
  setTimeout(again, 60000)
}
if (typeof document !== 'undefined') signInCard()
