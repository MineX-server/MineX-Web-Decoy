// Call after the Toly guide has been mounted. The watch URL never receives a game session.
export function installArenaLink(guide, watchURL) {
  const allowed = ['http://127.0.0.1:17844/watch', 'https://arena.minex.gg/watch']
  if (!allowed.includes(watchURL)) throw new Error('Expected the exact Arena watch URL.')
  if (!guide || guide.id !== 'gw-guide') throw new Error('Expected the Toly guide.')
  const grid = guide.querySelector('.gw-panel > .grid')
  if (!grid) throw new Error('The guide is missing its topic grid.')
  const current = grid.querySelector('[data-arena-watch]')
  if (current) return current
  const button = guide.ownerDocument.createElement('button')
  button.type = 'button'
  button.dataset.arenaWatch = 'true'
  button.innerHTML =
    '<span aria-hidden="true">↗</span><div><b>Watch Agent Arena</b><small>Open the match in a new tab</small></div>'
  button.addEventListener('click', (event) => {
    // Leave the guide open. The default topic handler otherwise closes it and captures the pointer.
    event.stopPropagation()
    window.open(watchURL, '_blank', 'noopener,noreferrer')
  })
  grid.append(button)
  return button
}
