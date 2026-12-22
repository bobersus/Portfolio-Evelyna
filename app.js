'use strict';

const $ = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const make = (tag, text) => {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  return element;
};
const offline = $('#embedded');
const menu = $('.menu');
const links = all('nav a');
function setMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
  menu.querySelector('path').setAttribute('d', open ? 'M4 4l16 16M20 4 4 20' : 'M2 5h20M2 12h20M2 19h20');
}
menu.onclick = () => setMenu(menu.getAttribute('aria-expanded') !== 'true');
document.addEventListener('click', event => {
  if (!menu.contains(event.target)) setMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    setMenu(false);
    menu.focus();
  }
});
function updateSection() {
  const offset = $('header').offsetHeight + 40;
  const bottom = window.scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
  const active = bottom ? links.at(-1) : links.filter(a => $(a.hash).getBoundingClientRect().top <= offset).pop() || links[0];
  for (const a of links) {
    if (a === active) a.setAttribute('aria-current','location');
    else a.removeAttribute('aria-current');
  }
}
window.addEventListener('scroll', updateSection, {passive:true});
window.addEventListener('resize', updateSection);

for (const dialog of all('dialog')) {
  dialog.querySelector('.close').onclick = () => dialog.close();
  dialog.addEventListener('click', event => {
    const rect = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom)) dialog.close();
  });
}

let noticeTimer;
function notify(message) {
  const el = $('.notice');
  ($('dialog[open]') || document.body).append(el);
  el.textContent = message;
  el.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { el.hidden = true; }, 5300);
}
function readData(blob) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
function download(blob, name) {
  const link = make('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

// Only the owner can publish changes through GitHub. Drafts never leave this browser.
let data = {photos:[null,null], works:[]};
let published;
const draft = $('.draft');
const maxBytes = 23 * 1024 * 1024; // Stay under GitHub's 25 MiB web upload limit, including base64.
const dbKey = 'teacher-portfolio-v1:' + location.pathname.replace(/index\.html$/, '');
function localDraft(action, value) {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open(dbKey, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('draft');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('draft', action === 'read' ? 'readonly' : 'readwrite');
      const store = tx.objectStore('draft');
      const op = action === 'read' ? store.get(1) : action === 'delete' ? store.delete(1) : store.put(value, 1);
      tx.oncomplete = () => resolve(op.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}
async function load() {
  if (offline) {
    data = JSON.parse(offline.textContent);
  } else {
    try {
      const response = await fetch('portfolio.json', {cache:'no-cache'});
      if (!response.ok) throw Error();
      published = await response.json();
      data = published;
    } catch {
      notify('Не удалось загрузить фотографии и работы. Проверьте соединение и обновите страницу.');
    }
    try {
      const saved = await localDraft('read');
      if (saved && JSON.stringify(saved) !== JSON.stringify(published)) {
        data = saved;
        draft.hidden = false;
      } else if (saved) await localDraft('delete');
    } catch {
      notify('Браузер закрыл доступ к хранилищу. Скачайте изменения до закрытия страницы.');
    }
  }
  render();
  if (location.hash === '#summary') $('#summary').scrollIntoView({behavior:'instant'});
  updateSection();
}
async function commit(next, dialog) {
  if (new Blob([JSON.stringify(next)]).size > maxBytes) {
    notify('В портфолио помещается около 17 МБ файлов. Выберите файл меньшего размера.');
    return;
  }
  data = next;
  dialog.close();
  const changed = JSON.stringify(data) !== JSON.stringify(published);
  render();
  draft.hidden = !changed;
  try {
    await localDraft(changed ? 'write' : 'delete', data);
  } catch {
    notify('Не хватило места для черновика. Скачайте портфолио до закрытия страницы.');
  }
}
draft.querySelector('.icon-button').onclick = () => { draft.hidden = true; };

// The two album prints
const figures = all('figure');
const originals = figures.map(figure => figure.querySelector('img').cloneNode());
const photoDialog = $('#photo-dialog');
const photoInput = $('#photo-file');
const photoPreview = $('.preview img');
const savePhoto = $('#save-photo');
let slot, pendingPhoto;

function editPhoto(index) {
  slot = index;
  photoInput.value = '';
  pendingPhoto = data.photos[slot];
  $('#photo-title').textContent = pendingPhoto ? 'Изменить фото' : 'Добавить фото';
  if (pendingPhoto) photoPreview.src = pendingPhoto;
  else photoPreview.removeAttribute('src');
  $('#delete-photo').hidden = !pendingPhoto;
  savePhoto.disabled = true;
  photoDialog.querySelector('.picker span').textContent = pendingPhoto ? 'Заменить фото' : 'Выбрать фото';
  photoDialog.showModal();
}
photoInput.onchange = async () => {
  const file = photoInput.files[0];
  if (!file) return;
  savePhoto.disabled = true;
  const temp = URL.createObjectURL(file);
  try {
    const photo = new Image();
    photo.src = temp;
    await photo.decode();
    if (!photoDialog.open || photoInput.files[0] !== file) return;
    const canvas = make('canvas');
    const scale = Math.min(1,1800/Math.max(photo.naturalWidth,photo.naturalHeight));
    canvas.width = Math.max(1, Math.round(photo.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(photo.naturalHeight * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(photo,0,0,canvas.width,canvas.height);
    pendingPhoto = canvas.toDataURL('image/jpeg',.9);
    photoPreview.src = pendingPhoto;
    savePhoto.disabled = false;
  } catch {
    notify('Не удалось открыть фото. Попробуйте изображение JPG или PNG.');
  } finally { URL.revokeObjectURL(temp); }
};
function changePhoto(photo) {
  const photos = data.photos.slice();
  photos[slot] = photo;
  commit({...data,photos}, photoDialog);
}
savePhoto.onclick = () => changePhoto(pendingPhoto);
$('#delete-photo').onclick = () => {
  if (confirm('Убрать это фото и вернуть иллюстрацию?')) changePhoto(null);
};

function render() {
  const editing = !offline && (draft.hidden === false || !published ||
    !published.works.length || location.hash === '#edit' || editingMode);
  if (editing) editingMode = true;
  document.body.classList.toggle('published', !editing);
  $('#edit').hidden = editing || !!offline;
  figures.forEach((figure, index) => {
    const url = data.photos[index];
    const frame = figure.querySelector('.print');
    const img = originals[index].cloneNode();
    const label = index ? 'второе фото' : 'первое фото';
    const button = figure.querySelector('.camera');
    button.title = (url ? 'Изменить ' : 'Добавить ') + label;
    button.setAttribute('aria-label', button.title);
    button.onclick = () => editPhoto(index);
    frame.classList.toggle('zoom',!!url);
    if (url) {
      img.className = 'custom';
      img.src = url;
      img.alt = 'Фотография из портфолио ' + (index + 1);
      frame.setAttribute('role','button');
      frame.tabIndex = 0;
      frame.setAttribute('aria-label','Открыть ' + label);
      frame.onclick = () => viewFile(img.alt, 'photo-' + (index+1) + '.jpg', url);
      frame.onkeydown = event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          frame.click();
        }
      };
    } else {
      frame.removeAttribute('role');
      frame.removeAttribute('tabindex');
      frame.removeAttribute('aria-label');
      frame.onclick = editing ? () => editPhoto(index) : null;
      frame.onkeydown = null;
    }
    frame.replaceChildren(img);
  });
  const list = $('#work-list');
  list.replaceChildren();
  if (!editing && !data.works.length) list.append(make('p','Работы пока не добавлены.'));
  for (const [index, work] of data.works.entries()) {
    const item = make('article');
    item.className = 'work-item';
    const open = make('button');
    open.className = 'open-file';
    const badge = make('span',extension(work.name).toUpperCase());
    badge.className = 'file-type';
    const text = make('span');
    text.append(make('strong',work.title),make('span',work.description));
    open.append(badge,text);
    open.onclick = () => viewFile(work.title,work.name,work.content);
    const edit = make('button');
    edit.className = 'icon-button author';
    edit.setAttribute('aria-label','Изменить работу «' + work.title + '»');
    edit.innerHTML = '<svg class="icon"><use href="#pen"/></svg>';
    edit.onclick = () => editWork(index);
    item.append(open,edit);
    list.append(item);
  }
  $('#reset').hidden = offline || !published || JSON.stringify(data) === JSON.stringify(published);
}
let editingMode = false;
$('#edit').onclick = () => {
  editingMode = true;
  render();
  $('#portfolio').scrollIntoView();
};

// Works
const formDialog = $('#work-form');
const form = $('#work-form form');
const workFile = $('#work-file');
const title = form.elements.namedItem('title');
const description = form.elements.namedItem('description');
const extension = name => name.split('.').pop().toLowerCase();
let selected;

function editWork(index) {
  form.reset();
  selected = index;
  const current = data.works[index];
  title.value = current?.title || '';
  description.value = current?.description || '';
  $('#work-heading').textContent = current ? 'Изменить работу' : 'Добавить работу';
  $('#file-label').textContent = current?.name || 'Выбрать файл';
  $('#delete-work').hidden = !current;
  formDialog.showModal();
}
$('#add-work').onclick = () => editWork(-1);
workFile.onchange = () => {
  const file = workFile.files[0];
  $('#file-label').textContent = file?.name || data.works[selected]?.name || 'Выбрать файл';
  if (file && !title.value.trim()) title.value = file.name.replace(/\.[^.]+$/,'').replaceAll('_',' ').slice(0,100);
};
form.onsubmit = async event => {
  event.preventDefault();
  const file = workFile.files[0];
  const current = data.works[selected];
  if (!file && !current) return notify('Сначала прикрепите файл работы.');
  if (file && (!file.size || !workFile.accept.split(',').includes('.' + extension(file.name)))) {
    return notify('Выберите непустой документ, презентацию, фото, таблицу, MP4, MP3 или ZIP.');
  }
  if (file?.size > 17*1024*1024) return notify('Размер файла превышает 17 МБ.');
  if (!title.value.trim() || !description.value.trim()) return notify('Заполните название и описание.');
  const submit = form.querySelector('[type=submit]');
  submit.disabled = true;
  try {
    const work = {
      title:title.value.trim(), description:description.value.trim(), name:file?.name || current.name,
      content:file ? await readData(file) : current.content
    };
    if (!formDialog.open) return;
    const works = data.works.slice();
    if (current) works[selected] = work;
    else works.push(work);
    await commit({...data,works},formDialog);
  } catch {
    notify('Не удалось прочитать файл. Выберите его заново.');
  } finally { submit.disabled = false; }
};
$('#delete-work').onclick = () => {
  if (confirm('Удалить работу из черновика?')) {
    commit({...data, works:data.works.filter((_,index) => selected !== index)},formDialog);
  }
};

// Extract only document text from modern Office or OpenDocument files.
// Never insert document markup into the page.
function officePreview(bytes) {
  let remaining = 6 * 1024 * 1024;
  const entries = fflate.unzipSync(bytes, {
    filter: entry => {
      if (!/^(word\/document|ppt\/slides\/slide\d+|content)\.xml$/.test(entry.name)) return false;
      remaining -= entry.originalSize;
      return remaining >= 0;
    }
  });
  const result = make('div');
  result.className = 'excerpt';
  const names = Object.keys(entries).sort((a,b) => a.localeCompare(b,'en',{numeric:true}));
  for (const name of names) {
    const xml = new DOMParser().parseFromString(new TextDecoder().decode(entries[name]),'application/xml');
    const paragraphs = [...xml.getElementsByTagNameNS('*','p')].map(p => p.textContent.trim()).filter(Boolean);
    if (!paragraphs.length) continue;
    if (name.startsWith('ppt/')) result.append(make('h3','Слайд ' + name.match(/\d+/)[0]));
    for (const p of paragraphs) result.append(make('p',p));
  }
  if (!result.childElementCount) throw Error();
  return result;
}
const viewer = $('#viewer');
const content = $('#view-content');
const mime = {
  txt:'text/plain', jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png', webp:'image/webp',
  mp4:'video/mp4',mp3:'audio/mpeg',pdf:'application/pdf'
};
function viewFile(label, name, url) {
  const ext = extension(name);
  const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',')+1)), char => char.charCodeAt(0));
  const blob = new Blob([bytes],{type:mime[ext] || 'application/octet-stream'});
  const src = URL.createObjectURL(blob);
  const save = $('#viewer a');
  save.href = src;
  save.download = name;
  $('#viewer-title').textContent = label;
  content.replaceChildren();
  if (['jpg','jpeg','png','webp'].includes(ext)) {
    const img = make('img');
    img.src = src;
    img.alt = label;
    content.append(img);
  } else if (['mp4','mp3'].includes(ext)) {
    const player = make(ext === 'mp4' ? 'video' : 'audio');
    player.src = src;
    player.controls = true;
    content.append(player);
  } else if (ext === 'pdf') {
    const tab = make('a','Открыть PDF в новой вкладке');
    tab.className = 'text-btn';
    tab.target = '_blank';
    tab.rel = 'noopener';
    tab.href = src;
    content.append(tab);
    if (navigator.pdfViewerEnabled) {
      const frame = make('iframe');
      frame.title = label;
      frame.src = src;
      content.append(frame);
    }
  } else if (ext === 'txt') {
    content.append(make('pre',new TextDecoder().decode(bytes)));
  } else if (['docx','pptx','odt','odp'].includes(ext)) {
    try {
      const preview = officePreview(bytes);
      content.append(make('p','Текст без оформления. Скачайте оригинал, чтобы увидеть все иллюстрации и стили.'),preview);
    } catch { /* Offer the original file if a preview is unavailable. */ }
  }
  if (!content.childElementCount) {
    content.append(make('p',name),make('p','Скачайте файл, чтобы открыть его в приложении на вашем устройстве.'));
  }
  viewer.showModal();
}
viewer.onclose = () => {
  content.replaceChildren();
  URL.revokeObjectURL($('#viewer a').href);
};

// Export a portable read-only copy. Embed assets from the original page,
// not the live DOM, to avoid saving editor state and local paths.
const share = $('#share');
for (const element of all('[data-share]')) element.onclick = () => share.showModal();
$('#export-data').onclick = () => download(new Blob([JSON.stringify(data)],{type:'application/json'}),'portfolio.json');
$('#reset').onclick = async () => {
  if (!published || !confirm('Сбросить все местные изменения и открыть опубликованную версию?')) return;
  await localDraft('delete');
  editingMode = false;
  data = published;
  draft.hidden = true;
  share.close();
  render();
};

async function getAsset(path) {
  const response = await fetch(path);
  if (!response.ok) throw Error(path);
  return response;
}
async function portablePage() {
  const resources = new Map();
  function inline(path) {
    if (!resources.has(path)) resources.set(path,getAsset(path).then(r => r.blob()).then(readData));
    return resources.get(path);
  }
  const html = await (await getAsset('index.html')).text();
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const css = await (await getAsset('style.css')).text();
  let inlineCss = css;
  await Promise.all([...css.matchAll(/url\((assets\/[^)]+)\)/g)].map(async ([_,path]) => {
    const url = await inline(path);
    inlineCss = inlineCss.replaceAll(path,url);
  }));
  doc.querySelector('link[rel=stylesheet]').replaceWith(make('style',inlineCss));
  const icon = doc.querySelector('link[rel=icon]');
  icon.href = await inline(icon.getAttribute('href'));
  await Promise.all([...doc.querySelectorAll('img[src]')].map(async img => { img.src = await inline(img.getAttribute('src')); }));
  const embedded = make('script');
  embedded.id = 'embedded';
  embedded.type = 'application/json';
  embedded.textContent = JSON.stringify(data).replaceAll('<','\\u003c');
  doc.body.append(embedded);
  doc.body.classList.add('published');
  for (const script of [...doc.querySelectorAll('script[src]')]) {
    const code = await (await getAsset(script.getAttribute('src'))).text();
    const s = make('script',code.replace(/<\/script/gi,'<\\/script'));
    doc.body.append(s);
    script.remove();
  }
  const license = await Promise.all(['assets/fflate-LICENSE.txt','assets/fonts/caveat.txt',
    'assets/fonts/lora.txt','assets/fonts/nunitosans.txt'].map(async path => (await getAsset(path)).text()));
  const licenses = make('pre',license.join('\n\n'));
  licenses.hidden = true;
  doc.body.append(licenses);
  return new Blob(['<!doctype html>\n',doc.documentElement.outerHTML],{type:'text/html;charset=utf-8'});
}
$('#download').onclick = async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    download(await portablePage(),'portfolio.html');
  } catch {
    notify('Не удалось собрать сайт. Проверьте соединение и повторите попытку.');
  } finally { button.disabled = false; }
};
load();
