// Score SVG comes from the engine but carries text from the opened file, so it
// is inserted only after scripts, event handlers and outside links are removed.
// Shared by the editor and the Playground.
(function initSvgSanitize(root) {
  function sanitizedScoreSvg(svg) {
    const parsed = new DOMParser().parseFromString(String(svg), 'image/svg+xml');
    const root = parsed.documentElement;
    if (root.localName !== 'svg' || parsed.querySelector('parsererror')) throw new Error('Rendered score is not valid SVG');
    root.querySelectorAll('script, foreignObject, iframe, object, embed, audio, video, image, a, animate, animateMotion, animateTransform, set').forEach((element) => element.remove());
    // Names only, without building attribute lists: a long score has tens of
    // thousands of elements and this runs after every edit.
    root.querySelectorAll('*').forEach((element) => {
      for (const attribute of element.getAttributeNames()) {
        const name = attribute.toLowerCase();
        if (name.startsWith('on') || ((name === 'href' || name === 'xlink:href') && !element.getAttribute(attribute).trim().startsWith('#'))) element.removeAttribute(attribute);
      }
    });
    return document.adoptNode(root);
  }
  root.sanitizedScoreSvg = sanitizedScoreSvg;
})(globalThis);
