// Zielaufloesung fuer cp/ln in der Shell-Guarde.
//
// Warum getrennt: die Erkennung von `-t/--target-directory` ist eigene
// Logik mit eigenen Faellen (Single-Dash-, `--`- und `=`-Form). Sie haengt
// an einer eigenen Pruefung und staucht shell-guard.mjs unter die
// 400-Zeilen-Grenze, ohne die Guard-Logik zu kompaktieren.

export function copyTargetDir(words, startIndex) {
  let targetDir = ''
  for (let i = startIndex + 1; i < words.length; i += 1) {
    const word = words[i]
    if (word === '-t' || word === '--target-directory') targetDir = words[i + 1] || ''
    else if (word.startsWith('--target-directory=')) targetDir = word.slice('--target-directory='.length)
    else if (/^-t.+/.test(word) && !word.startsWith('--')) targetDir = word.slice(2)
  }
  return targetDir
}