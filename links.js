// Makes the links between this site's pages open without a wait.
//
// Every browser: when someone rests the pointer on a link, starts to tap it or tabs to it, the page is fetched into the
// browser's cache. iPhones and iPads have no pointer to rest, so there the links in view are fetched once the page has
// settled. Chrome and Edge also build the page ahead, unless the person turned preloading off.
//
// The app's own page (app/) is only fetched, never built ahead: starting it downloads several MB. Downloads and other
// sites are left alone, and nothing is fetched when the browser is asked to save data.
(function () {
  'use strict'
  const dir = location.pathname.slice(0, location.pathname.lastIndexOf('/') + 1)
  const FRESH_MS = 9 * 60 * 1000 // GitHub Pages lets browsers keep a page for 10 minutes

  /** The address to fetch for a link, or null when it should be left alone. */
  function pageOf(link) {
    if (!link || link.hasAttribute('download') || link.target === '_blank') return null
    const url = new URL(link.href, location.href)
    if (url.origin !== location.origin || !url.pathname.startsWith(dir)) return null
    const path = url.pathname.slice(dir.length)
    if (path === location.pathname.slice(dir.length) || (path && path !== 'app/' && !/^[\w-]+\.html$/.test(path))) return null
    return url.origin + url.pathname
  }

  const fetchedAt = new Map()
  function fetchAhead(link) {
    const href = pageOf(link), net = navigator.connection
    if (!href || (net && (net.saveData || /2g/.test(net.effectiveType || '')))) return
    if (Date.now() - (fetchedAt.get(href) || -Infinity) < FRESH_MS) return
    fetchedAt.set(href, Date.now())
    fetch(href, { priority: 'low' }).then(r => r.text()).catch(() => fetchedAt.delete(href))
  }

  const linkIn = e => (e.target instanceof Element ? e.target.closest('a[href]') : null)
  let timer = 0
  document.addEventListener('pointerover', e => {
    const link = e.pointerType === 'touch' ? null : linkIn(e)
    clearTimeout(timer)
    if (link) timer = setTimeout(() => fetchAhead(link), 80)
  }, { passive: true })
  for (const type of ['touchstart', 'mousedown', 'focusin']) document.addEventListener(type, e => fetchAhead(linkIn(e)), { passive: true })

  if (HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules')) {
    const inSite = [`${dir}`, `${dir}*.html`].map(pathname => ({ href_matches: { pathname } }))
    const not = [{ not: { href_matches: { pathname: `${dir}app/*` } } }, { not: { href_matches: { pathname: location.pathname } } },
      { not: { selector_matches: '[download], [target=_blank]' } }]
    const rules = document.createElement('script')
    rules.type = 'speculationrules'
    rules.textContent = JSON.stringify({ prerender: [{ where: { and: [{ or: inSite }, ...not] }, eagerness: 'moderate' }] })
    document.head.append(rules)
  }

  // Safari can't build pages ahead, and a tap gives too little warning: fetch the links in view instead
  if (!('prerendering' in document) && matchMedia('(hover: none)').matches && window.IntersectionObserver) {
    const seen = new IntersectionObserver(list => {
      for (const e of list) if (e.isIntersecting) { seen.unobserve(e.target); fetchAhead(e.target) }
    })
    const start = () => setTimeout(() => document.querySelectorAll('a[href]').forEach(a => seen.observe(a)), 500)
    if (document.readyState === 'complete') start(); else addEventListener('load', start, { once: true })
  }
})()
