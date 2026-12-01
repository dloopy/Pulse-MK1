// A timer that keeps ticking when the tab is in the background, where the page's own timers are throttled.
let id = null
self.onmessage = (e) => {
  clearInterval(id)
  id = e.data > 0 ? setInterval(() => self.postMessage(0), e.data) : null
}
