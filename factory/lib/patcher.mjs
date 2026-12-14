// Atomare Patch-Schnittstelle fuer den Operator.
//
// Ein Patch ist eine JSON-Datenbeschreibung, kein Node-Skript. Das ist keine
// Geschmacksfrage: die Schnittstelle haengt an der HTTP-API des Daemons. Wuerde
// sie `node patches/Patch-00N.mjs` ausfuehren, waere sie eine Remote-Code-
// Ausfuehrung mit Schleife drumherum.
//
// Garantien, ehrlich benannt:
//   1. Geplant wird vollstaendig, bevor geschrieben wird. Ein Konflikt in
//      Datei 3 verhindert jeden Schreibzugriff auf Datei 1.
//   2. Jede geschriebene Datei entsteht per Temp-Datei + Rename, also nie halb.
//   3. Schlaegt ein Schreibvorgang fehl, werden alle bereits geschriebenen
//      Dateien aus dem Backup zurueckgeholt und gegen den Vor-Hash geprueft.
//   4. Ein Journal unter `.factory-patch/` haelt Vor-/Nach-Hash und Backup.
//      Ein spaeterer Rollback ist damit moeglich, auch nach einem Neustart.
//
// Was hier NICHT garantiert wird: Stromausfall mitten im Rename. Der
// Prozess-Crash ist abgedeckt, der Stromausfall nicht. Wer das anders darstellt,
// verkauft eine Luege.
//
// Diese Datei ist nur noch die Fassade. Die Teile liegen in `patcher/`:
//   paths.mjs   Pfad-, Hash- und Sperr-Primitive (Root, Symlink, Windows-Fallen)
//   text.mjs    Zeilenenden, Ankerzaehlung, atomares Schreiben
//   bundle.mjs  Bundle-Schema und Laden
//   plan.mjs    Planung samt Fingerabdruck und Reihen-Simulation
//   journal.mjs Lock, Journal, Rollback
//   apply.mjs   Apply und Verify
// Aufrufer (factory/patch.mjs, factory/server.mjs, factory/test/patches.mjs)
// importieren unveraendert aus dieser Datei.
export {
  JOURNAL_DIR, PATCH_DIR, sha256, canonicalRoot, safeRelativePath, resolveInside,
  configuredPatchRoot,
} from './patcher/paths.mjs'
export { writeFileAtomic } from './patcher/text.mjs'
export { validateBundle, loadBundles } from './patcher/bundle.mjs'
export { planBundle, planSeries } from './patcher/plan.mjs'
export { applyBundle, verifyBundle } from './patcher/apply.mjs'
export { listJournals, rollbackJournal, removeJournalDir } from './patcher/journal.mjs'
