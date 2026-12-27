// For the browser checks: a screen in Hindi has no English left on it.
import assert from 'node:assert/strict';

// Words that stay in English on a Hindi screen: names of things, codes, and places as people typed them.
const stays = /GharSahyogi|Founding 100|UPI(?: PIN| ID)?|UPI-0001|IST|GST|PIN|PDF|DELETE|iPhone|iPad|Chrome|Safari|Mac|Linux|Windows|Share|Add to Home Screen|English|GS\/[\d-]+\/\d+|[\w.]+@[\w.]+|#\d+|Baner|Aundh|Kothrud|Sector 56|OpenStreetMap/g;
export async function noEnglish(tab, name, extra = []) {
  const found = await tab.evaluate(() => {
    const left = [];
    const own = element => element.closest('[data-own],[translate="no"],script,style,noscript');
    const walk = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) if (!own(walk.currentNode.parentElement) && walk.currentNode.parentElement.localName !== 'textarea') left.push(walk.currentNode.data);
    for (const element of document.querySelectorAll('[placeholder],[aria-label],[title],[alt]')) {
      if (!own(element)) for (const name of ['placeholder','aria-label','title','alt']) left.push(element.getAttribute(name) ?? '');
    }
    return left;
  });
  const english = [...new Set(found.map(text => extra.reduce((rest,word) => rest.replaceAll(word,''),text.replace(stays,'')).replace(/\s+/g,' ').trim()))].filter(text => /[A-Za-z]{2}/.test(text));
  assert.deepEqual(english,[],name + ' still has English');
}
