// Save a tender backup ZIP. Chrome / Edge open a "Save as" window so any folder can be chosen;
// other browsers put it in Downloads. Returns false if the user cancels.
export async function saveBackup(t, today) {
  const name = `Backup_${String(t.tenderNumber).replace(/[^A-Za-z0-9_-]+/g, "_")}_${today}.zip`;
  let handle = null;
  if (window.showSaveFilePicker) {
    try { handle = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: "ZIP file", accept: { "application/zip": [".zip"] } }] }); }
    catch (e) { if (e.name === "AbortError") return false; throw e; }
  }
  const res = await fetch(`/api/progress/tenders/${t.id}/archive-backup`);
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || "Backup failed");
  const blob = await res.blob();
  if (handle) { const w = await handle.createWritable(); await w.write(blob); await w.close(); }
  else { const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url); }
  return true;
}
