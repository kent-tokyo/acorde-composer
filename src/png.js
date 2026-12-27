// Draws one SVG page as a PNG image.
(function initPng(root) {
  // `longSide` pixels on the longer side: about 200 dpi on an A4 page.
  async function fromSvg(svg, longSide = 2400) {
    const element = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
    const box = (element.getAttribute('viewBox') || '').split(/[ ,]+/).map(Number);
    const width = box[2] || parseFloat(element.getAttribute('width'));
    const height = box[3] || parseFloat(element.getAttribute('height'));
    if (!(width > 0 && height > 0)) throw new Error('the page has no size');
    if (!box[2]) element.setAttribute('viewBox', `0 0 ${width} ${height}`);
    const scale = longSide / Math.max(width, height);
    const pixels = [Math.round(width * scale), Math.round(height * scale)];
    // The size is stated on the drawing itself, so it is rasterised sharp.
    element.setAttribute('width', pixels[0]);
    element.setAttribute('height', pixels[1]);
    const image = new Image();
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(element)], { type: 'image/svg+xml' }));
    try {
      image.src = url;
      await image.decode();
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = pixels;
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('the browser could not make the image');
      return new Uint8Array(await blob.arrayBuffer());
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  root.AcordePng = { fromSvg };
})(window);
