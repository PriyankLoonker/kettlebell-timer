// Private mailbox for the Kettlebell timer. Runs in your own Google account.
// It only adds files: logs and feedback to the INBOX folder, videos to the VIDEOS folder.
// Both folder ids are in Project Settings > Script properties, so videos can go to any folder you own.
// Saving into a folder the script did not make needs Google's full Drive permission. No keys live in this file.
const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const props = () => PropertiesService.getScriptProperties();
const auth = () => ({Authorization: 'Bearer ' + ScriptApp.getOAuthToken()});

// Run once. Makes the folders and the key, then prints the key in the log.
function setup() {
  const p = props();
  if (!p.getProperty('KEY')) {
    const root = folder_('Kettlebell app');
    p.setProperties({INBOX: folder_('Inbox', root), VIDEOS: folder_('Form videos', root), KEY: Utilities.getUuid().replace(/-/g, '')});
  }
  console.log('Key for the app: ' + p.getProperty('KEY'));
}
// Run after changing a folder. Shows where files will go.
function check() {
  ['INBOX', 'VIDEOS'].forEach(k => {
    const f = JSON.parse(UrlFetchApp.fetch(API + '/' + props().getProperty(k) + '?fields=name,capabilities/canAddChildren', {headers: auth()}).getContentText());
    console.log(k + ': ' + f.name + ', can save: ' + f.capabilities.canAddChildren);
  });
}
function folder_(name, parent) {
  const meta = {name: name, mimeType: 'application/vnd.google-apps.folder'};
  if (parent) meta.parents = [parent];
  const r = UrlFetchApp.fetch(API, {method: 'post', contentType: 'application/json', headers: auth(), payload: JSON.stringify(meta)});
  return JSON.parse(r.getContentText()).id;
}

function doGet() { return out_({ok: true}); }
function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents), p = props(), key = p.getProperty('KEY');
    if (!key || d.key !== key) return out_({ok: false, error: 'Wrong key'});
    if (d.type === 'ping') return out_({ok: true});
    if (d.type === 'text') { text_(d, p.getProperty('INBOX')); return out_({ok: true}); }
    if (d.type === 'start') return out_({ok: true, session: start_(d, p.getProperty('VIDEOS'))});
    if (d.type === 'chunk') return out_(chunk_(d));
    return out_({ok: false, error: 'Unknown request'});
  } catch (err) { return out_({ok: false, error: String(err).slice(0, 200)}); }
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
const clean_ = s => String(s).replace(/[\\/:*?"<>|\n\r]/g, ' ').slice(0, 120);

function text_(d, parent) {
  const b = 'kb' + Utilities.getUuid(), meta = {name: clean_(d.name), parents: [parent], mimeType: 'text/markdown'};
  const body = '--' + b + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) +
    '\r\n--' + b + '\r\nContent-Type: text/markdown; charset=UTF-8\r\n\r\n' + String(d.text).slice(0, 100000) + '\r\n--' + b + '--';
  UrlFetchApp.fetch(UPLOAD + '?uploadType=multipart', {method: 'post', contentType: 'multipart/related; boundary=' + b, headers: auth(), payload: Utilities.newBlob(body).getBytes()});
}
// Videos arrive in pieces, so size is not limited by Apps Script's 50 MB request cap.
function start_(d, parent) {
  const r = UrlFetchApp.fetch(UPLOAD + '?uploadType=resumable', {method: 'post', contentType: 'application/json; charset=UTF-8',
    headers: Object.assign({'X-Upload-Content-Type': d.mime}, auth()), payload: JSON.stringify({name: clean_(d.name), parents: [parent]})});
  const h = r.getHeaders(), id = Utilities.getUuid();
  CacheService.getScriptCache().put(id, h.Location || h.location, 21600);
  return id;
}
function chunk_(d) {
  const url = CacheService.getScriptCache().get(d.session);
  if (!url) return {ok: false, error: 'Upload expired. Start again.'};
  const bytes = Utilities.base64Decode(d.data), end = d.from + bytes.length - 1;
  const r = UrlFetchApp.fetch(url, {method: 'put', headers: {'Content-Range': 'bytes ' + d.from + '-' + end + '/' + d.total}, payload: bytes, muteHttpExceptions: true, followRedirects: false});
  const c = r.getResponseCode();
  return c === 308 || c === 200 || c === 201 ? {ok: true, done: c !== 308} : {ok: false, error: 'Drive said ' + c};
}
