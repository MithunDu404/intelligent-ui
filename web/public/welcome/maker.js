// Works out the dust's shapes away from the page, so nothing stands still meanwhile.
"use strict";
importScripts("data.js", "shapes.js");

const MAKES = { saturn, globe: async () => globe(await landAt()), dna, caffeine, ripple, music, apps, few: () => apps(false) };
const warm = (pale, deep, h) => { const stops = [hex(pale), hex(deep)]; return (p) => ramp(stops, p.y / h); };
// How the points of a picture look: colour, light and size, from where they are in it.
const LOOKS = {
  words: () => { const color = hex(INK.night); return () => ({ color, light: 0.9, size: 0.6 }); },
  spelled: ({ height: h }) => { const at = warm(INK.night, INK.sun, h); return (p) => ({ color: at(p), light: 1, size: 0.95 }); },
  name: (_, calmDown) => {
    const pale = hex(INK.night), hot = hex(INK.sun), size = 0.7 + 0.35 * calmDown;
    return (p, rand) => ({ color: p.r > 100 ? hot : pale, light: p.r > 100 ? 1 : 0.88 + rand() * 0.12, size });
  },
};

onmessage = async ({ data: { name, count, picture, page, at, scale = 1, every, calmDown } }) => {
  try {
    points = count;
    let made;
    if (picture) {
      made = inPlace(page, fromPicture(picture.width, picture.height, (x) => x.drawImage(picture, 0, 0)), at, scale, LOOKS[name](picture, calmDown), every);
      picture.close();
    } else made = await MAKES[name]();
    postMessage(made, [made.pos.buffer, made.col.buffer]);
  } catch (error) { postMessage({ error: `${name}: ${error.message}` }); }
};
