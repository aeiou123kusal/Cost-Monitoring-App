// Senaka Cost Monitoring - Drive storage bridge.
// Paste this whole file into a new Apps Script project (script.google.com), set SECRET below,
// then Deploy > New deployment > Web app > Execute as: Me, Who has access: Anyone.
// It stores the app's files in a Drive folder called "Senaka Cost Monitoring Data".
var SECRET = "CHANGE-THIS-TO-A-LONG-RANDOM-TEXT";
var FOLDER_NAME = "Senaka Cost Monitoring Data";

function folder_() {
  var it = DriveApp.getFoldersByName(FOLDER_NAME);
  return it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER_NAME);
}
function find_(f, name) {
  var it = f.getFilesByName(name);
  return it.hasNext() ? it.next() : null;
}
function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function doPost(e) {
  var r;
  try { r = JSON.parse(e.postData.contents); } catch (x) { return out_({ error: "bad request" }); }
  if (r.secret !== SECRET) return out_({ error: "wrong secret" });
  var f = folder_();
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (r.action === "list") {
      var files = [], it = f.getFiles();
      while (it.hasNext()) { var x = it.next(); files.push({ path: x.getName(), size: x.getSize() }); }
      return out_({ files: files });
    }
    if (r.action === "get") {
      var g = find_(f, r.path);
      return out_(g ? { data: Utilities.base64Encode(g.getBlob().getBytes()) } : { data: null });
    }
    if (r.action === "put") {
      var bytes = Utilities.base64Decode(r.data);
      var blob = Utilities.newBlob(bytes, "application/octet-stream", r.path);
      var old = find_(f, r.path);
      if (old) old.setTrashed(true);
      f.createFile(blob);
      return out_({ ok: true });
    }
    if (r.action === "delete") {
      var d = find_(f, r.path); if (d) d.setTrashed(true);
      return out_({ ok: true });
    }
    return out_({ error: "unknown action" });
  } finally { lock.releaseLock(); }
}
function doGet() { return out_({ ok: true, note: "Senaka storage bridge is running" }); }
