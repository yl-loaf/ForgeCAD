// Google sends its sign-in window back here with the answer after the #. It goes to the ForgeCAD page that asked (only
// pages of this site can hear it) and is taken out of the address at once.
const answer = (location.hash || location.search).slice(1)
history.replaceState(null, '', location.pathname)
if (answer) { const ch = new BroadcastChannel('forgecad-google'); ch.postMessage(answer); ch.close() }
setTimeout(() => window.close(), 300)
