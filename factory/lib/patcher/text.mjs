// Textbehandlung und atomares Schreiben. Kein Zustand, keine Policy: nur
// Zeilenenden, Ankerzaehlung und der Temp-Datei-Rename.
import { randomBytes } from 'node:crypto'
import { closeSync, fsyncSync, openSync, renameSync, unlinkSync, writeSync } from 'node:fs'
import path from 'node:path'
import { fail } from './paths.mjs'

// Windows-Checkouts tragen CRLF. Anker in Bundles sind LF-notiert, sonst waere
// dieselbe Datei auf zwei Rechnern ein anderer String. Gemischte Zeilenenden
// werden abgelehnt statt still umgeschrieben: das waere ein Diff, den niemand
// bestellt hat.
export function lineEnding(text, rel) {
  const crlf = text.includes('\r\n')
  const lf = text.replace(/\r\n/g, '').includes('\n')
  if (crlf && lf) throw fail('patch_conflict', `${rel}: gemischte Zeilenenden`)
  return crlf ? '\r\n' : '\n'
}

export function normalizeEol(text, eol) {
  return eol === '\r\n' ? text.replace(/\r\n/g, '\n') : text
}

export function restoreEol(text, eol) {
  return eol === '\r\n' ? text.replace(/\n/g, '\r\n') : text
}

export function countOccurrences(haystack, needle) {
  if (!needle) return 0
  let count = 0
  let at = haystack.indexOf(needle)
  while (at !== -1) {
    count += 1
    at = haystack.indexOf(needle, at + needle.length)
  }
  return count
}

export function applyEditsToText(text, spec) {
  const eol = lineEnding(text, spec.path)
  let content = normalizeEol(text, eol)
  for (const edit of spec.edits) {
    if (countOccurrences(content, edit.find) !== edit.count) {
      throw fail('patch_conflict', `${spec.path}: Anker hat sich zwischen Plan und Apply geaendert`)
    }
    content = content.split(edit.find).join(edit.replace)
  }
  return restoreEol(content, eol)
}

// Ein Rename ist atomar, aber nicht dauerhaft: ohne fsync kann der Inhalt nach
// einem Stromausfall fehlen, waehrend der Name schon auf die neue Datei zeigt.
// Beides gehoert zusammen — sonst ist "atomar" nur eine Aussage ueber SIGKILL.
function syncDir(dir) {
  // Windows kann Verzeichnisse nicht als Datei oeffnen. Dort bleibt der Rename
  // die beste verfuegbare Grenze; der Inhalt selbst ist bereits geflusht.
  let fd = null
  try {
    fd = openSync(dir, 'r')
    fsyncSync(fd)
  } catch {
    // Ein fehlgeschlagener Verzeichnis-Flush macht den Write nicht kaputt.
  } finally {
    if (fd !== null) {
      // Aufraeumen beim Schliessen: der Handle ist danach wertlos, der Fehler aendert nichts.
      try { closeSync(fd) } catch {}
    }
  }
}

export function writeFileAtomic(abs, content) {
  const dir = path.dirname(abs)
  const tmp = path.join(dir, `.factory-patch-tmp-${process.pid}-${randomBytes(4).toString('hex')}`)
  let fd = null
  try {
    fd = openSync(tmp, 'w')
    writeSync(fd, content)
    fsyncSync(fd)
    closeSync(fd)
    fd = null
    renameSync(tmp, abs)
    syncDir(dir)
  } catch (error) {
    if (fd !== null) {
      // Aufraeumen beim Schliessen: der Handle ist danach wertlos, der Fehler aendert nichts.
      try { closeSync(fd) } catch {}
    }
    // Aufraeumen: die Datei soll weg sein; fehlt sie schon, ist das Ziel erreicht.
    try { unlinkSync(tmp) } catch {}
    throw error
  }
}
