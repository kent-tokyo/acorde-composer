// Score SVG comes from the engine but carries text from the opened file, so it
// is inserted only after scripts, event handlers and outside links are removed.
// Shared by the editor and the Playground.
(function initSvgSanitize(root) {
  function sanitizedScoreSvg(svg) {
    const parsed = new DOMParser().parseFromString(String(svg), 'image/svg+xml');
    const root = parsed.documentElement;
    if (root.localName !== 'svg' || parsed.querySelector('parsererror')) throw new Error('Rendered score is not valid SVG');
    root.querySelectorAll('script, foreignObject, iframe, object, embed, audio, video, image, a, animate, animateMotion, animateTransform, set').forEach((element) => element.remove());
    root.querySelectorAll('*').forEach((element) =>
      [...element.attributes].forEach((attribute) => {
        const name = attribute.name.toLowerCase();
        const value = attribute.value.trim();
        if (name.startsWith('on') || ((name === 'href' || name === 'xlink:href') && !value.startsWith('#'))) element.removeAttribute(attribute.name);
      }),
    );
    return document.importNode(root, true);
  }
  root.sanitizedScoreSvg = sanitizedScoreSvg;
})(globalThis);
