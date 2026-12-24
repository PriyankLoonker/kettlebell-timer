// Sends each new video in the VIDEOS folder to Gemini and saves its report in the INBOX folder.
// Needs a script property GEMINI (the API key). Optional: MODEL. Run watch() on a timer, every 10 minutes.
const GEM = 'https://generativelanguage.googleapis.com/';

const PROMPT = name => `This is a kettlebell training video named "${name}". You are a second pair of eyes for a strength coach.
Watch the whole clip. Report only what you can see. If the angle or light hides something, write "can't see". Never guess the weight or a joint angle you cannot see.
"Left" and "right" always mean the lifter's own left and right. If he faces the camera, his left is on the right of the picture.

Write in plain English, short lines, in Markdown, with these headings:

## Clip
Lift, camera angle, length, and what the angle cannot show.
## Reps
A table with one row per rep: number, arm, time at the top (m:ss), elbow locked (yes, no, can't see), arm when the bell lands (vertical, leaning out, leaning in), arm at the end of the hold (same words), hold at the top in seconds, anything wrong.
The arm often lands vertical and then drifts, so check both moments. Call it a press-out only if the bell has already settled on the forearm while the elbow is still bent.
## Left against right
The clearest differences, with times.
## Main fix
The one fault that matters most, the times that show it, and how sure you are (high, medium, low).
## Safety
Anything risky, with times. Otherwise "Nothing seen".
## Reel
The best 5 to 12 seconds to cut (start and end), why, whether the framing works for a vertical Reel, two hooks of at most 8 words that say something only this clip shows, and one caption of at most 25 words. No false claims, no hashtags.`;

function watch() {
  const p = props(), key = p.getProperty('GEMINI'), lock = LockService.getScriptLock();
  if (!key) return console.log('Add the script property GEMINI first.');
  if (!lock.tryLock(1000)) return;
  try {
    const q = "'" + p.getProperty('VIDEOS') + "' in parents and mimeType contains 'video/' and trashed = false";
    const files = JSON.parse(UrlFetchApp.fetch(API + '?pageSize=50&orderBy=createdTime&fields=files(id,name,size,mimeType,createdTime,appProperties,videoMediaMetadata)&q=' + encodeURIComponent(q), {headers: auth()}).getContentText()).files;
    const f = files.find(x => !/\(form check\)/.test(x.name) && !(x.appProperties && x.appProperties.kbReport) &&
      (x.videoMediaMetadata && x.videoMediaMetadata.durationMillis || Date.now() - new Date(x.createdTime) > 36e5));
    if (!f) return console.log('Nothing new.');
    const tries = +(f.appProperties && f.appProperties.kbTries || 0) + 1;
    try {
      const text = report_(f, key, (p.getProperty('MODEL') || 'gemini-4-hydrogen,gemini-3.8-flash').split(','));
      text_({name: 'gemini ' + f.name.replace(/\.\w+$/, '') + '.md', text: 'Gemini report on ' + f.name + '\nhttps://drive.google.com/file/d/' + f.id + '/view\n\n' + text}, p.getProperty('INBOX'));
      mark_(f.id, {kbReport: 'done'});
      console.log('Report saved: ' + f.name);
    } catch (e) {
      const m = String(e.message || e).slice(0, 300);
      console.log(f.name + ': ' + m);
      if (/^(429|503)/.test(m)) return; // busy or free limit reached, try again on a later run
      mark_(f.id, tries < 3 ? {kbTries: String(tries)} : {kbReport: 'failed'});
      if (tries >= 3) text_({name: 'gemini failed ' + f.name + '.md', text: 'Gemini could not report on ' + f.name + ' after 3 tries.\n\n' + m}, p.getProperty('INBOX'));
    }
  } finally { lock.releaseLock(); }
}
function mark_(id, o) { UrlFetchApp.fetch(API + '/' + id, {method: 'patch', contentType: 'application/json', headers: auth(), payload: JSON.stringify({appProperties: o})}); }
function gem_(url, key, o) {
  const r = UrlFetchApp.fetch(url, Object.assign({muteHttpExceptions: true}, o, {headers: Object.assign({'x-goog-api-key': key}, o && o.headers)}));
  if (r.getResponseCode() >= 300) throw new Error(r.getResponseCode() + ' ' + r.getContentText().slice(0, 250));
  return r;
}
function report_(f, key, models) {
  // Copy the video from Drive to Gemini in 8 MB pieces.
  const total = +f.size, step = 8 * 1048576;
  const h = gem_(GEM + 'upload/v1beta/files', key, {method: 'post', contentType: 'application/json', payload: JSON.stringify({file: {display_name: f.id}}),
    headers: {'X-Goog-Upload-Protocol': 'resumable', 'X-Goog-Upload-Command': 'start', 'X-Goog-Upload-Header-Content-Length': String(total), 'X-Goog-Upload-Header-Content-Type': f.mimeType}}).getHeaders();
  const to = h['x-goog-upload-url'] || h['X-Goog-Upload-URL'] || h['X-Goog-Upload-Url'];
  let g;
  for (let a = 0; a < total; a += step) {
    const b = Math.min(total, a + step), part = UrlFetchApp.fetch(API + '/' + f.id + '?alt=media', {headers: Object.assign({Range: 'bytes=' + a + '-' + (b - 1)}, auth())}).getBlob(); // a blob passes straight through; a byte array takes minutes
    const r = gem_(to, key, {method: 'post', contentType: 'application/octet-stream', payload: part, headers: {'X-Goog-Upload-Offset': String(a), 'X-Goog-Upload-Command': b === total ? 'upload, finalize' : 'upload'}});
    if (b === total) g = JSON.parse(r.getContentText()).file;
  }
  console.log('Copied to Gemini');
  try {
    for (let i = 0; g.state === 'PROCESSING' && i < 30; i++) { Utilities.sleep(4000); g = JSON.parse(gem_(GEM + 'v1beta/' + g.name, key, {}).getContentText()); }
    if (g.state !== 'ACTIVE') throw new Error('Gemini could not read the video: ' + g.state);
    console.log('Gemini has read it');
    const sec = f.videoMediaMetadata && f.videoMediaMetadata.durationMillis / 1000 || 60, fps = Math.max(1, Math.min(10, Math.floor(700 / sec)));
    const ask = JSON.stringify({contents: [{role: 'user', parts: [{fileData: {mimeType: g.mimeType, fileUri: g.uri}, videoMetadata: {fps: fps}}, {text: PROMPT(f.name)}]}]});
    let d, model;
    for (let i = 0; i < models.length && !d; i++) {
      model = models[i].trim();
      try { d = JSON.parse(gem_(GEM + 'v1beta/models/' + model + ':generateContent', key, {method: 'post', contentType: 'application/json', payload: ask}).getContentText()); }
      catch (e) { console.log(model + ': ' + String(e.message).slice(0, 120)); if (i === models.length - 1 || !/^(404|429|500|503)|time/i.test(e.message)) throw e; }
    }
    const c = d.candidates && d.candidates[0], text = c && c.content && (c.content.parts || []).filter(x => x.text && !x.thought).map(x => x.text).join('');
    if (!text) throw new Error('Empty answer: ' + JSON.stringify(c && c.finishReason || d.promptFeedback || ''));
    return text + '\n\n---\n' + model + ', ' + fps + ' frames a second, ' + (d.usageMetadata && d.usageMetadata.totalTokenCount || '?') + ' tokens';
  } finally { try { gem_(GEM + 'v1beta/' + g.name, key, {method: 'delete'}); } catch (e) {} }
}
