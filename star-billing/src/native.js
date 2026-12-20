// PDF creation and the Android share sheet / file saving.
import { render } from 'preact';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { registerPlugin } from '@capacitor/core';
const WhatsApp = registerPlugin('WhatsApp');

const isNative = () => Capacitor.isNativePlatform();

/** Render JSX pages (each a .paper, 794px wide) into an A4 PDF. Returns base64 (no prefix). */
export async function makePdf(pagesVNode, onProgress) {
  const [{ jsPDF }, { default: html2canvas }] = await Promise.all([import('jspdf'), import('html2canvas')]);
  const host = document.createElement('div');
  host.className = 'pdf-host';
  document.body.appendChild(host);
  render(pagesVNode, host);
  await document.fonts.ready;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const pages = [...host.querySelectorAll('.paper')];
  const W = 210, H = 297;
  let first = true;
  try {
    for (let i = 0; i < pages.length; i++) {
      onProgress?.(i + 1, pages.length);
      const canvas = await html2canvas(pages[i], { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false });
      // slice tall pages into A4 heights
      const pxPerMm = canvas.width / W;
      const pagePx = Math.floor(H * pxPerMm);
      for (let y = 0; y < canvas.height; y += pagePx) {
        const h = Math.min(pagePx, canvas.height - y);
        if (h < 40 && y > 0) break;
        const c = document.createElement('canvas');
        c.width = canvas.width; c.height = h;
        c.getContext('2d').drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
        if (!first) pdf.addPage();
        first = false;
        pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, W, h / pxPerMm);
      }
    }
  } finally {
    render(null, host);
    host.remove();
  }
  return pdf.output('datauristring').split(',')[1];
}

const safe = (name) => name.replace(/[^\w.\- ]+/g, '_').replace(/\s+/g, '_');

/** Share a base64 file through Android's share sheet (WhatsApp, Gmail, Drive…). */
export async function shareFile(base64, fileName, mime, text) {
  fileName = safe(fileName);
  if (!isNative()) return downloadBrowser(base64, fileName, mime);
  const res = await Filesystem.writeFile({ path: fileName, data: base64, directory: Directory.Cache });
  await Share.share({ title: fileName, text: text || undefined, files: [res.uri], dialogTitle: 'Share' });
}

/** Send a file straight into WhatsApp; opens the party's chat when a mobile number is known. */
export async function whatsappFile(base64, fileName, mime, text, mobile) {
  fileName = safe(fileName);
  let phone = String(mobile || '').replace(/\D/g, '');
  if (phone.length === 10) phone = '91' + phone;
  if (phone.length === 11 && phone.startsWith('0')) phone = '91' + phone.slice(1);
  if (!isNative()) return downloadBrowser(base64, fileName, mime);
  const res = await Filesystem.writeFile({ path: fileName, data: base64, directory: Directory.Cache });
  try {
    await WhatsApp.shareFile({ path: res.uri, mime, text: text || '', phone: phone.length >= 12 ? phone : '' });
  } catch (e) {
    if (e?.code === 'NOT_INSTALLED' || /not installed/i.test(e?.message || '')) {
      await Share.share({ title: fileName, text: text || undefined, files: [res.uri], dialogTitle: 'Share' });
    } else throw e;
  }
}

/** Save into the phone's Documents/StarBilling folder. Returns a readable location. */
export async function saveFile(base64OrText, fileName, mime, { text = false, folder = 'StarBilling' } = {}) {
  fileName = safe(fileName);
  if (!isNative()) { downloadBrowser(text ? btoa(unescape(encodeURIComponent(base64OrText))) : base64OrText, fileName, mime); return 'Downloads'; }
  await Filesystem.writeFile({
    path: `${folder}/${fileName}`,
    data: base64OrText,
    directory: Directory.Documents,
    recursive: true,
    ...(text ? { encoding: Encoding.UTF8 } : {}),
  });
  return `Documents/${folder}/${fileName}`;
}

function downloadBrowser(base64, fileName, mime) {
  const a = document.createElement('a');
  a.href = `data:${mime};base64,${base64}`;
  a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
}

export const textToB64 = (s) => btoa(unescape(encodeURIComponent(s)));
export { isNative };
