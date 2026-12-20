'use strict'
// This file is inlined only in the portable replay. It never calls the lab.
const video = document.getElementById('feed')
const chapters = [...document.querySelectorAll('[data-time]')]
function navigate() {
  const view = ['#watch', '#agents', '#play'].includes(location.hash) ? location.hash : '#watch'
  for (const section of document.querySelectorAll('main > section'))
    section.hidden = '#' + section.id !== view
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === view) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }
  if (view !== '#watch') video.pause()
  window.scrollTo(0, 0)
}
for (const button of chapters) {
  button.addEventListener('click', () => {
    video.currentTime = Number(button.dataset.time)
    video.play().catch(() => {})
  })
}
video.addEventListener('timeupdate', () => {
  const current = chapters.filter((b) => Number(b.dataset.time) <= video.currentTime).pop()
  for (const b of chapters) b.setAttribute('aria-pressed', String(b === current))
})
window.addEventListener('hashchange', navigate)
navigate()
