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
    const message = String(error?.message || error).replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]))
    shell.innerHTML = '<div class="l4-boot-error" role="alert"><b>Die Oberfläche konnte nicht starten.</b><span>'
      + message
      + '</span><span>Seite neu laden. Bleibt der Fehler, steht er in der Browser-Konsole.</span></div>'
  }
})
