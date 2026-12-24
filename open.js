'use strict';
(() => {
  const note = document.querySelector('#hint');
  const meter = document.querySelector('progress');
  const retry = document.querySelector('button');
  retry.onclick = () => location.reload();
  // The invitation may be opened again with a different fragment in the same tab.
  addEventListener('hashchange', () => location.reload());

  async function fetchGift() {
    const reply = await fetch('./snow.bin?v=3', {credentials:'omit', referrerPolicy:'no-referrer'});
    if (!reply.ok) throw new Error('HTTP ' + reply.status);
    // The size reported by a proxy may refer to compressed bytes.
    // The reader yields decoded chunks. Authenticate the whole file with GCM.
    const size = 13654659;
    let data;
    if (!reply.body) {
      data = new Uint8Array(await reply.arrayBuffer());
    } else {
      const reader = reply.body.getReader(), chunks = [];
      let pos = 0;
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        chunks.push(part.value);
        pos += part.value.byteLength;
        meter.value = Math.min(95, Math.round(95 * pos / size));
      }
      data = new Uint8Array(await new Blob(chunks).arrayBuffer());
    }
    if (data.length !== size) throw new Error('Kích thước ' + data.length + '/' + size);
    return data;
  }

  function unpack(buffer) {
    const utf8 = new TextDecoder();
    const length = new DataView(buffer).getUint32(0);
    const entries = JSON.parse(utf8.decode(new Uint8Array(buffer, 4, length)));
    let pos = 4 + length;
    const types = {webp:'image/webp',mp3:'audio/mpeg',ttf:'font/ttf'};
    const assets = Object.create(null);
    const text = Object.create(null);
    for (const [name, count] of entries) {
      const bytes = new Uint8Array(buffer, pos, count);
      const type = types[name.split('.').pop()];
      if (type) assets[name] = URL.createObjectURL(new Blob([bytes], {type}));
      else text[name] = utf8.decode(bytes);
      pos += count;
    }
    if (pos !== buffer.byteLength) throw new Error('Incomplete archive');
    const resolve = s => s.replace(/(?:img|fonts)\/[a-z0-9]+\.(?:webp|ttf)/gi, path => assets[path]);
    const code = [
      "'use strict';",
      'const file = path => (' + JSON.stringify(assets) + ')[path];',
      ...['voices.js','scene.js','music.js','app.js'].map(f => resolve(text[f]))
    ].join('\n;\n');
    return {body:text['body.html'], css:resolve(text['style.css']), code};
  }

  function mount(game) {
    const style = document.createElement('style');
    style.textContent = game.css;
    document.head.appendChild(style);
    document.getElementById('waiting').remove();
    document.body.innerHTML = game.body;
    const script = document.createElement('script');
    script.src = URL.createObjectURL(new Blob([game.code], {type:'text/javascript'}));
    script.onload = () => URL.revokeObjectURL(script.src);
    document.body.appendChild(script);
  }

  async function openGift() {
    const invite = location.hash.slice(1);
    if (!invite) return;
    const err = 'Khóa chưa đúng. Cả nhà mở lại đường dẫn đầy đủ anh hai gửi nhé!';
    if (!/^[\w-]{43}$/.test(invite)) {note.textContent = err; return}
    if (!window.crypto?.subtle) {
      note.textContent = 'Hãy mở đường dẫn HTTPS trong Safari hoặc Chrome để xem quà nhé!';
      return;
    }
    meter.hidden = false;
    note.textContent = 'Đang mang quà về cho cả nhà…';
    let step = 1;
    try {
      const raw = Uint8Array.from(atob(invite.replace(/-/g,'+').replace(/_/g,'/')+'='), c=>c.charCodeAt(0));
      const key = await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
      step = 2;
      const data = await fetchGift();
      step = 3;
      note.textContent = 'Đang mở quà…';
      const buffer = await crypto.subtle.decrypt({name:'AES-GCM',iv:data.subarray(0,12)},key,data.subarray(12));
      meter.value = 100;
      step = 4;
      mount(unpack(buffer));
    } catch (error) {
      meter.hidden = true;
      retry.hidden = false;
      const code = /^HTTP |^Kích thước /.test(error.message) ? error.message : error.name;
      note.textContent = error.name === 'OperationError' ? err : 'Chưa tải được món quà. Thử lại nha! (' + step + ' · ' + code + ')';
    }
  }
  openGift();
})();
