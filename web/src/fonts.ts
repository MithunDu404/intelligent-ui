const FILES = {
  latin: { url: new URL("../node_modules/@fontsource-variable/anek-devanagari/files/anek-devanagari-latin-standard-normal.woff2", import.meta.url), range: "U+0000-00FF,U+2000-206F,U+2212" },
  devanagari: { url: new URL("../node_modules/@fontsource-variable/anek-devanagari/files/anek-devanagari-devanagari-standard-normal.woff2", import.meta.url), range: "U+0900-097F,U+200C-200D,U+20B9" },
};

/** The app's font as bytes, for places that can't load it themselves: the widget frame and saved images. Already cached by the page. */
export async function fontFiles(text: string) {
  const used = [FILES.latin, ...(/[ऀ-ॿ₹]/.test(text) ? [FILES.devanagari] : [])];
  return Promise.all(used.map(async ({ url, range }) => ({
    data: await (await fetch(url)).arrayBuffer(),
    descriptors: { weight: "100 800", stretch: "75% 125%", unicodeRange: range },
  })));
}
