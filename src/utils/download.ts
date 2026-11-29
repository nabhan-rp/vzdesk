export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  downloadBlobFile(filename, blob);
}

export function downloadBlobFile(
  filename: string,
  data: Blob | Uint8Array | ArrayBuffer,
  mimeType = 'application/octet-stream'
) {
  let blob: Blob;
  if (data instanceof Blob) {
    blob = data;
  } else if (data instanceof Uint8Array) {
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    blob = new Blob([copy.buffer], { type: mimeType });
  } else {
    blob = new Blob([data], { type: mimeType });
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Longer revocation delay prevents Safari/iOS and slower mobile downloads from aborting mid-save
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function downloadBinaryFile(
  filename: string,
  data: Blob | Uint8Array | ArrayBuffer,
  mimeType = 'application/octet-stream'
) {
  downloadBlobFile(filename, data, mimeType);
}

export function slugifyFilename(title: string, ext: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${base || 'vz-desk-file'}.${ext.replace(/^\./, '')}`;
}
