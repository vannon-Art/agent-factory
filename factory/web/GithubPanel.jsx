// GitHub im L4-Drawer: die bestehende Konnektor-Logik aus github.js wird
// gemountet, nicht neu erfunden. Damit gelten dieselben Routen, dieselbe
// Statusanzeige und dieselben Worktree-Regeln wie im klassischen Leitstand.
import React, { useEffect, useRef } from 'react'
import { githubSection, wireGithub } from '/ui/github.js'

export function GithubPanel({ store }) {
  const host = useRef(null)

  useEffect(() => {
    const node = host.current
    if (!node) return undefined
    // Der Drawer traegt den Titel bereits; die Sektion beginnt mit dem Status.
    node.innerHTML = githubSection({ heading: false })
    void wireGithub().catch((error) => {
      store.showToast?.('GitHub nicht lesbar: ' + (error?.message || error))
    })
    return () => {
      node.innerHTML = ''
    }
  }, [store])

  return <div className="l4-github" ref={host} />
}
