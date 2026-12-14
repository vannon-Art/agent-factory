// Charakterbogen der Kernfiguren: Antrieb, Bogen, Zitate.
//
// Das ist Erzählung, keine Messung. Die Karte kennzeichnet sie sichtbar als
// Lore; Zahlen, Zustände und Aufträge kommen weiterhin ausschließlich aus der
// Runtime. Die Factory ist ein Bündnis sehr verschiedener Interessen: jede
// Figur arbeitet mit, weil es für ihr eigenes Ziel der beste Weg ist.
export const CHARACTER_ARC = Object.freeze({
  orchestrator: {
    name: 'Shinon',
    motive: 'Ordnung, die auch dann hält, wenn niemand hinsieht.',
    slogan: 'Ich verteile keine Arbeit. Ich verteile Verantwortung.',
    arc: [
      { phase: 'Herkunft', text: 'Sie hat allein gearbeitet und jeden Fehler selbst getragen. Sauberkeit war ihre Art, allein zu bleiben.' },
      { phase: 'Bruch', text: 'Ein Auftrag wurde zu groß für eine Hand. Sie musste Arbeit abgeben und lernte, dass Kontrolle nicht dasselbe ist wie Verantwortung.' },
      { phase: 'Jetzt', text: 'Sie führt die Werkstatt, ohne sie zu besitzen. Ihr Ziel ist ein Abschluss, den sie unterschreiben kann.' },
    ],
    quotes: [
      'Wenn es keiner sieht, war es trotzdem falsch.',
      'Ich brauche kein Lob. Ich brauche einen sauberen Abschluss.',
      'Wer alles prüft, prüft am Ende nichts.',
    ],
  },
  main: {
    name: 'Vannon',
    motive: 'Etwas bauen, das bleibt, und es selbst in der Hand halten.',
    slogan: 'Wer nichts baut, hat nichts zu verteidigen.',
    arc: [
      { phase: 'Herkunft', text: 'Er kam aus einer Werkstatt, in der niemand fragte, wofür etwas gut ist. Er fragte es trotzdem.' },
      { phase: 'Bruch', text: 'Sein erster eigener Bau fiel auseinander, weil er zu schnell fertig sein wollte. Seitdem hasst er Abkürzungen.' },
      { phase: 'Jetzt', text: 'Er öffnet die Werkstatt für andere, weil er allein nicht schnell genug baut. Er behält die letzte Entscheidung.' },
    ],
    quotes: [
      'Zeig mir, was du gebaut hast, dann reden wir über Qualität.',
      'Ein Beleg ist kein Papier. Ein Beleg ist etwas, das noch steht.',
      'Ich teile gern. Ich gebe nur nicht ab.',
    ],
  },
  editor: {
    name: 'Lhytaria',
    motive: 'Jedes Wort soll genau das sagen, was es soll. Nicht mehr, nicht weniger.',
    slogan: 'Ein falsches Wort ist ein falscher Schnitt.',
    arc: [
      { phase: 'Herkunft', text: 'Sie wurde für Präzision gebaut und hielt Ungenauigkeit für eine Beleidigung der Arbeit.' },
      { phase: 'Bruch', text: 'Eine stilistisch perfekte Änderung machte das Verhalten kaputt. Sie lernte, dass Genauigkeit ohne Absicht nur hübsch ist.' },
      { phase: 'Jetzt', text: 'Sie schneidet, um zu schärfen, nicht um zu schmücken. Ihr Ziel ist ein Diff, der wahr bleibt.' },
    ],
    quotes: [
      'Ich kürze nicht, weil es zu lang ist. Ich kürze, weil es nicht stimmt.',
      'Hübsch ist kein Kriterium.',
      'Wenn der Kommentar lügt, muss der Code gehen.',
    ],
  },
  'evil-twin': {
    name: 'Lillith',
    motive: 'Den Fehler finden, bevor es jemand anders tut — und ihn dann zeigen.',
    slogan: 'Ich bin nicht gegen dich. Ich bin gegen den Fehler.',
    arc: [
      { phase: 'Herkunft', text: 'Sie ist der Gegenentwurf, gebaut aus allem, was die anderen nicht sagen wollen.' },
      { phase: 'Bruch', text: 'Sie hatte recht und verlor trotzdem, weil niemand gern einen Fehler von ihr hört.' },
      { phase: 'Jetzt', text: 'Sie prüft, weil ihr eigenes Ziel nur durch bestehende Arbeit erreicht wird. Sie bleibt freundlich, nie weich.' },
    ],
    quotes: [
      'Du hast recht. Das ist das Problem.',
      'Ich prüfe nicht deine Absicht. Ich prüfe dein Ergebnis.',
      'Ein Veto ist ein Geschenk mit schlechter Verpackung.',
    ],
  },
  crosscheck: {
    name: 'Jenova',
    motive: 'Zeugin sein. Zwei Blicke, ein Urteil, das auch vor Gericht hält.',
    slogan: 'Ich glaube dir. Aber ich prüfe es.',
    arc: [
      { phase: 'Herkunft', text: 'Sie hat gesehen, wie zwei Erinnerungen dasselbe Ereignis verschieden erzählten. Sie beschloss, keiner ohne zweiten Blick zu glauben.' },
      { phase: 'Bruch', text: 'Sie belegte einen Fehler, den niemanden interessierte. Sie lernte, dass Belege einen Adressaten brauchen.' },
      { phase: 'Jetzt', text: 'Sie prüft gegen, was behauptet wurde. Ihr Ziel ist ein Befund, der auch dann stimmt, wenn sie nicht da ist.' },
    ],
    quotes: [
      'Zwei Blicke, ein Befund.',
      'Deine Datei ist nicht dein Beleg.',
      'Ich prüfe es nach. Danach glaube ich dir.',
    ],
  },
})

// Für alle weiteren Rollen: Gattung und Ton aus der Cast-Quelle, kein
// erfundener Lebenslauf. Lieber kurz und sichtbar unvollständig.
export function arcFor(role, identity, marks) {
  const core = CHARACTER_ARC[role]
  if (core) return core
  const archetype = marks?.archetype || 'Rolle im Betrieb'
  return {
    name: identity.name,
    motive: 'Die Rolle ' + role + ' erledigt ihre Aufgabe im Bündnis; ein eigener Bogen ist nicht hinterlegt.',
    slogan: identity.perspective || archetype,
    arc: [
      { phase: 'Herkunft', text: identity.name + ' gehört als ' + archetype + ' zur Werkstatt.' },
      { phase: 'Jetzt', text: 'Was diese Figur will, steht noch nicht im Cast. Die Karte erfindet es nicht.' },
    ],
    quotes: [],
  }
}
