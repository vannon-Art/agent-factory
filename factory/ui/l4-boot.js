// L4-Boot: der einzige Einstieg unter `/`. Er mountet die neue Oberfläche.
// Kein zweiter Store, kein Event-Client, kein Scheduler: die Oberfläche liest
// ihre Daten selbst über `/api`. Was hier nicht steht, läuft auch nicht.
async function boot() {
  const shell = document.getElementById('app-shell')
  if (!shell) throw new Error('L4-Shell fehlt')
  const { mountL4App } = await import('/ui-dist/l4-app.js')
  mountL4App(shell)
}

void boot().catch((error) => {
  console.error('L4-Boot fehlgeschlagen:', error)
  const shell = document.getElementById('app-shell')
  if (shell) {
    shell.innerHTML = '<div class="l4-boot-error"><b>L4 konnte nicht starten.</b><span>'
      + String(error?.message || error).replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]))
      + '</span><span>Es gibt keinen zweiten Leitstand zum Ausweichen: Seite neu laden, sonst ins Daemon-Log sehen.</span></div>'
  }
})
