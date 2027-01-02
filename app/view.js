// Opens a robot behind a shared link: view.html#<secret>. Browsers keep what follows the # to themselves, so neither this website
// nor the database ever gets it. The app's side of the same is src/renderer/net/linkCrypt.ts.
export const DATABASE = 'https://forgecad-ca9a0-default-rtdb.asia-southeast1.firebasedatabase.app'
export const GONE = 'This link does not work. It may have run out, been deleted by its owner, or not have been copied completely.'

const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0))
const text = s => new TextEncoder().encode(s)
function b64(data) { let s = ''; for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000)); return btoa(s) }
async function derive(secret, what) {
  const from = await crypto.subtle.importKey('raw', text(secret), 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: text(`forgecad link ${what}`) }, from, 256))
}

/** The robot behind a link, compressed as it was sent, and when the link ends. */
export async function openLink(secret, get = fetch) {
  if (!/^[\w-]{22}$/.test(secret)) throw new Error(GONE)
  const id = b64(await derive(secret, 'name')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const ask = async path => {
    const r = await get(`${DATABASE}/${path}.json`, { cache: 'no-store' }).catch(() => { throw new Error('No connection. Check the internet and open the link again.') })
    if (r.status === 401 || r.status === 403) throw new Error(GONE)
    if (!r.ok) throw new Error('The server is busy. Try again later.')
    return r.json()
  }
  const [until, data] = await Promise.all([ask(`links/${id}/exp`), ask(`linkData/${id}`)])
  if (typeof data !== 'string') throw new Error(GONE)
  const all = bytes(data), key = await crypto.subtle.importKey('raw', await derive(secret, 'key'), 'AES-GCM', false, ['decrypt'])
  const robot = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12) }, key, all.subarray(12)).catch(() => { throw new Error(GONE) })
  return { robot: new Uint8Array(robot), until }
}

async function titleOf(robot) {
  const buf = new Uint8Array(await new Response(new Blob([robot]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  return JSON.parse(new TextDecoder().decode(buf.subarray(4, 4 + new DataView(buf.buffer).getUint32(0, true)))).title
}

if (typeof document !== 'undefined') {
  const $ = id => document.getElementById(id)
  addEventListener('hashchange', () => location.reload())
  openLink(location.hash.slice(1)).then(async ({ robot, until }) => {
    $('name').textContent = await titleOf(robot)
    document.title = `${$('name').textContent}, ForgeCAD`
    $('until').textContent = `This link works until ${new Date(until).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`
    $('model').textContent = b64(robot)
    $('err').style.display = 'none'; $('info').hidden = $('help').hidden = false
    const s = document.createElement('script'); s.src = 'view3d.js'
    s.onerror = () => { $('err').style.display = 'flex'; $('err').textContent = 'The 3D viewer did not load. Open the link again.' }
    document.body.append(s)
  }).catch(e => { $('err').textContent = e.message })
}
