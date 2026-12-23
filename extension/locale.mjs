export const packURL = (tag, file) => new URL(`./locales/${tag}/${file}`, import.meta.url);
export const loadCopy = tag => import(`./locales/${tag}.mjs`);

export async function readAsset(url) {
  const response = await fetch(url);
  if (!response.ok) throw Error(`${url}: HTTP ${response.status}`);
  return response;
}

export async function loadMeanings(tag) {
  const index = await readAsset(packURL(tag,'meanings.json')).then(response => response.json()).catch(() => null);
  if (index?.schemaVersion !== 1 || !index.entries || !index.forms) return null;
  index.verbs = new Set(index.verbs.split(' '));
  // The tables are looked up by English words, and an ordinary object would answer to constructor by itself.
  const tables = [index];
  for (const table of tables) {
    tables.push(...Object.values(table).filter(value => Object.getPrototypeOf(value) === Object.prototype));
    Object.setPrototypeOf(table,null);
  }
  return index;
}

export const readLanguages = async () => (await readAsset(new URL('./locales/index.json', import.meta.url))).json();

export function chooseLanguage(languages, saved, browser) {
  if (typeof saved === 'string' && Object.hasOwn(languages, saved.toLowerCase())) return languages[saved.toLowerCase()];
  let tag = browser.toLowerCase();
  while (tag) {
    if (Object.hasOwn(languages, tag)) return languages[tag];
    const end = tag.lastIndexOf('-');
    if (end < 0) break;
    tag = tag.slice(0, end);
  }
  return languages.ko;
}

export const format = (text, fields) => text.replace(/\{(\w+)\}/g, (_, key) => fields[key]);
