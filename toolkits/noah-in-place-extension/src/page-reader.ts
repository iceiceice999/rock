/** The last expression is returned by chrome.scripting.executeScript. No DOM writes. */
(() => {
  const url = new URL(location.href);
  const host = url.hostname.replace(/\.$/u, '');
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password
    || host === 'avoado.si' || host.endsWith('.avoado.si')) return null;

  const hiddenOrEditable = '[hidden], [inert], [aria-hidden="true"], [contenteditable], input, textarea, select, form';
  const compact = (value: string) => value.trim().replace(/\s+/gu, ' ').slice(0, 180);
  const headings: { text: string; box: { x: number; y: number; width: number; height: number } }[] = [];
  for (const heading of document.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6')) {
    if (headings.length >= 24) break;
    if (heading.closest(hiddenOrEditable)) continue;
    if (!heading.getClientRects().length || getComputedStyle(heading).visibility !== 'visible') continue;
    const text = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => node.parentElement?.closest(hiddenOrEditable + ', script, style, svg, img')
        ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    });
    let label = '';
    for (let node = text.nextNode(); node && label.length < 180; node = text.nextNode()) label += node.nodeValue?.slice(0, 180) ?? '';
    if (!compact(label)) continue;
    const { left, top, width, height } = heading.getBoundingClientRect();
    headings.push({ text: compact(label), box: { x: left + scrollX, y: top + scrollY, width, height } });
  }
  return { href: url.href, title: compact(document.title), link: url.origin + url.pathname, headings };
})();
