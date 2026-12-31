// Usage: node scripts/test-craft-import.mjs
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire, registerHooks } from 'node:module';

// The app imports without the .ts extension.
registerHooks({
  resolve: (spec, ctx, next) => (/^\.\.?\//.test(spec) && !path.extname(spec) && ctx.parentURL?.endsWith('.ts') ? next(spec + '.ts', ctx) : next(spec, ctx)),
});
const { parseItem } = await import('../renderer/src/parser/item-parser.ts');
const { canSimulate, importCandidates, importItem } = await import('../renderer/src/web/craft/craft-import.ts');
const { CURRENCIES, FLUXES, apply, essenceMaterials, modText, tierMap, tierOf } = await import('../renderer/src/web/craft/craft-engine.ts');

const root = path.resolve(import.meta.dirname, '..');
const dataDir = path.join(root, 'renderer/public/data/craft');
const index = JSON.parse(fs.readFileSync(path.join(dataDir, 'index.json'), 'utf8'));

function load(file) {
  const p = parseItem(fs.readFileSync(path.join(root, 'scripts/fixtures/items', file), 'utf8'));
  for (const slug of importCandidates(p, index.classes)) {
    const data = JSON.parse(fs.readFileSync(path.join(dataDir, slug + '.json'), 'utf8'));
    const r = importItem(p, data);
    if (r) return { p, r };
  }
  return null;
}

const dagger = load('obsidian-dagger-ambush-bleed.txt');
assert.ok(dagger, 'dagger imports');
assert.equal(dagger.r.item.base.name, 'Obsidian Dagger');
assert.equal(dagger.r.item.ilvl, 47);
assert.equal(dagger.r.item.rarity, 'rare');
assert.equal(dagger.r.item.mods.length + dagger.r.missed, 4);
assert.ok(dagger.r.item.mods.length >= 3, 'most dagger mods match: ' + dagger.r.missed + ' missed');
const phys = dagger.r.item.mods.find((m) => m.row.en.includes('increased Physical Damage'));
assert.deepEqual(phys?.vals, [130]);

const bow = load('obliterator-bow.txt');
assert.ok(bow, 'bow imports');
assert.ok(bow.r.item.mods.some((m) => m.fractured), 'fractured mod kept');
assert.ok(bow.r.item.mods.some((m) => m.src === 'desecrated'), 'desecrated mod kept');
console.log('ok (item copiado no simulador)', dagger.r.missed, bow.r.missed);

// The implicit keeps the roll of the copied item, runes come along and what the simulator has no place for is counted.
{
  assert.deepEqual(load('trarthan-cannon.txt').r.item.implicitVals, [33]);
  assert.deepEqual(load('ritual-dagger-corrupted-blood.txt').r.item.implicitVals, [23]);
  assert.equal(load('obsidian-dagger-ambush-bleed.txt').r.item.implicitVals, undefined, 'an implicit without a roll has nothing to keep');
  const anointed = load('amulet-anointed-normal.txt').r;
  const rune = load('behemoth-suit-rune-res.txt').r;
  assert.deepEqual([anointed.missed, anointed.left, rune.missed, rune.left, dagger.r.left], [0, 2, 0, 0, 0]);
  console.log('ok (implícito com o valor do item, runa importada e unção contada)');
}

// The tier shown is the one the game prints, on a modifier from an essence too.
{
  const { p, r } = load('behemoth-suit-rune-res.txt');
  const read = (slug) => JSON.parse(fs.readFileSync(path.join(dataDir, slug + '.json'), 'utf8'));
  const tm = tierMap(read(r.item.slug));
  const crafted = r.item.mods.find((m) => m.src === 'essence');
  assert.equal(modText(crafted, 'en'), '+32% to Lightning Resistance');
  assert.equal(tierOf(tm, crafted.row), p.mods.find((m) => m.origin === 'crafted').tier, 'tier do modificador de essência');
  // The rows of the 1.0 shields have no id. A line only the essence gives (Abyss) is a single tier.
  for (const slug of [r.item.slug, 'Tower_Shields']) {
    const data = read(slug);
    const shown = (name) => tierOf(tierMap(data), essenceMaterials(data).find((m) => m.name === name).row);
    assert.deepEqual(['Lesser Essence of Grounding', 'Essence of Grounding', 'Greater Essence of Grounding', 'Essence of the Abyss'].map(shown), [7, 5, 3, 1], slug);
  }
  console.log('ok (tier de essência igual ao do jogo)');
}

// A pasted item can't break the game's limits: one desecrated, a rare's count per side.
{
  const p = parseItem(fs.readFileSync(path.join(root, 'scripts/fixtures/items', 'obliterator-bow.txt'), 'utf8'));
  const data = JSON.parse(fs.readFileSync(path.join(dataDir, 'Bows.json'), 'utf8'));
  const allFrac = importItem({ ...p, mods: p.mods.map((m) => ({ ...m, origin: 'fractured' })) }, data);
  assert.ok(allFrac.item.mods.every((m) => m.fractured), 'reforged items have several fractured modifiers');
  const allDes = importItem({ ...p, mods: p.mods.map((m) => ({ ...m, origin: 'desecrated' })) }, data);
  assert.equal(allDes.item.mods.filter((m) => m.src === 'desecrated').length, 1);
  const pre = p.mods.filter((m) => m.kind === 'prefix');
  const many = importItem({ ...p, mods: [...p.mods, ...pre, ...pre] }, data);
  assert.ok([1, 2].every((g) => many.item.mods.filter((m) => m.row.gen === g).length <= many.item.cap));
  const magic = importItem({ ...p, rarity: 'Magic', mods: pre.slice(0, 2) }, data);
  assert.equal(magic.item.rarity, pre.length >= 2 ? 'rare' : 'magic', 'two prefixes do not fit a magic item');
  const ring = JSON.parse(fs.readFileSync(path.join(dataDir, 'Rings.json'), 'utf8'));
  const wide = ring.bases.find((b) => b.implicit.some((l) => /\+\d Prefix Modifiers? allowed/.test(l)));
  assert.ok(wide, 'anel com mais prefixos');
  const fams = new Map(ring.mods.filter((r) => r.gen === 1 && r.w > 0).map((r) => [r.fam, r]));
  const rows = [...fams.values()].slice(0, 6);
  const line = (r) => ({ kind: 'prefix', lines: r.en.split('\n').map((text) => [{ text: text.replace(/\(([+-]?\d+(?:\.\d+)?)[—–-][^)]*\)/g, '$1') }]) });
  const wideItem = importItem({ itemClass: 'Rings', rarity: 'Rare', name: 'x', base: wide.name, itemLevel: 82, mods: rows.map(line), properties: [], attrs: [] }, ring);
  assert.ok(wideItem.item.mods.length > 3, `${wide.name}: ${wideItem.item.mods.length} prefixos`);
  console.log('ok (limites do jogo na importação)');
}
{
  const can = (itemClass, base, rarity = 'Rare') => canSimulate({ itemClass, base, rarity }, index.classes);
  assert.deepEqual(['Tablet', 'Waystones', 'Relics', 'Life Flasks', 'Charms'].map((c) => can(c, 'x')), [false, false, false, false, false]);
  assert.deepEqual([can('Rings', 'Ruby Ring'), can('Jewels', 'Ruby'), can('Rings', 'Ruby Ring', 'Unique')], [true, true, false]);
  console.log('ok (quem abre no simulador)');
}
{
  // "Desecrated Prefix" is a modifier the player has not revealed yet: it takes a place on the item.
  const tiara = fs.readFileSync(path.join(root, 'scripts/fixtures/items/tiara-unrevealed-prefix.txt'), 'utf8');
  const suffix = tiara.replace(/\{ Crafted Suffix[^\n]*\n[^\n]*\n/, '').replace('{ Prefix Modifier "Veiled" }', '{ Suffix Modifier "Veiled" }').replace('Desecrated Prefix', 'Desecrated Suffix');
  for (const [text, gen, total] of [[tiara, 1, 6], [suffix, 2, 5]]) {
    const p = parseItem(text);
    const data = JSON.parse(fs.readFileSync(path.join(dataDir, 'Helmets_int.json'), 'utf8'));
    const r = importItem(p, data);
    assert.deepEqual(r.item.mods.filter((m) => m.unrevealed).map((m) => [m.row.gen, m.src]), [[gen, 'desecrated']]);
    assert.deepEqual([r.item.mods.length, r.missed], [total, 0]);
  }
  console.log('ok (modificador profanado ainda escondido)');
}
{
  // PoE2DB writes the three attributes in one line; the item has only its own.
  const data = JSON.parse(fs.readFileSync(path.join(dataDir, 'Amulets.json'), 'utf8'));
  for (const attr of ['Strength', 'Dexterity', 'Intelligence']) {
    const r = importItem(parseItem(`Item Class: Amulets\nRarity: Rare\nTest Thing\nJade Amulet\n--------\nItem Level: 82\n--------\n{ Suffix Modifier "of the Essence" — Attribute }\n9(7-10)% increased ${attr}`), data);
    assert.deepEqual([r.item.mods.map((m) => m.row.en), r.missed], [[`(7—10)% increased ${attr}`], 0]);
  }
  console.log('ok (essência perfeita de infinitude copiada do jogo)');
}

// An item of the pasted character comes in Path of Building's own text, not the game's.
{
  const { isPobItem, openPobItem } = await import('../renderer/src/web/craft/pob-item.ts');
  const { parseItems } = createRequire(import.meta.url)('../main/src/pob/pob-build-data.cjs');
  const all = index.classes.map((c) => JSON.parse(fs.readFileSync(path.join(dataDir, c.slug + '.json'), 'utf8')));
  const { rawById, byId } = parseItems(fs.readFileSync(path.join(root, 'scripts/fixtures/follow/pob-zahduk.xml'), 'utf8'));
  const opened = [...rawById].filter(([, raw]) => /^Rarity: RARE/.test(raw)).map(([id, raw]) => ({ item: byId.get(id), o: openPobItem(raw, all) }));
  assert.equal(opened.length, 7);
  for (const { item, o } of opened) {
    assert.equal(o?.r.item.base.name, item.base);
    assert.equal(o.r.missed, 0, item.name);
  }
  // [family, level of the row, tier, source, text]: corruption, quality and older leagues leave values above the range, and they stay.
  const seen = (name) => {
    const { d, r } = opened.find((x) => x.item.name === name).o;
    return r.item.mods.map((m) => [m.row.fam, m.row.lvl, tierOf(tierMap(d), m.row), m.src, modText(m, 'en')]);
  };
  assert.deepEqual(seen('Grim Corona'), [
    ['DefencesPercent', 65, 1, 'explicit', '134% increased Energy Shield'],
    ['IncreasedLife', 16, 8, 'explicit', '+34 to maximum Life'],
    ['ItemFoundRarityIncrease', 40, 1, 'explicit', '15% increased Rarity of Items found'],
    ['ColdResistance', 50, 4, 'explicit', '+29% to Cold Resistance'],
    ['LifeRegeneration', 58, 1, 'explicit', '22.9 Life Regeneration per second'],
    ['BaseLocalDefences', 60, 1, 'explicit', '+72 to maximum Energy Shield'],
  ]);
  assert.deepEqual(seen('Demon Clasp'), [
    ['IncreaseSocketedGemLevel', 75, 1, 'explicit', '+4 to Level of all Spell Skills'],
    ['SpellDamage', 75, 1, 'explicit', '42% increased Spell Damage'],
    ['IncreasedMana', 82, 1, 'explicit', '+188 to maximum Mana'],
    ['ItemFoundRarityIncrease', 40, 1, 'explicit', '18% increased Rarity of Items found'],
    ['IncreasedCastSpeed', 66, 1, 'explicit', '35% increased Cast Speed'],
    ['BaseSpirit', 54, 1, 'explicit', '+50 to Spirit'],
  ]);
  assert.deepEqual(seen('Rapture Spiral').map((x) => [x[2], x[3], x[4]]), [
    [1, 'explicit', '44% increased effect of Arcane Surge on you'],
    [1, 'explicit', '24% increased Cast Speed'],
    [3, 'explicit', '+26 to Intelligence'],
    [2, 'explicit', '+23% to Chaos Resistance'],
    [1, 'essence', '8% increased maximum Mana'],
    [3, 'explicit', '+133 to maximum Mana'],
  ]);
  assert.deepEqual(seen('Wrath Star').map((x) => [x[1], x[4]])[1], [70, '+184 to maximum Mana']);
  // No tags in this code: the two "maximum Energy Shield" lines are told apart, and every roll stays as it is.
  const robe = opened.find((x) => x.item.name === 'Victory Sanctuary').o.r.item;
  const texts = robe.mods.map((m) => modText(m, 'en')).sort();
  assert.deepEqual(texts, ['+29 to maximum Energy Shield\n42% increased Energy Shield', '+31% to Cold Resistance', '+37% to Fire Resistance', '+89 to maximum Energy Shield', '108% increased Energy Shield', '30% reduced Attribute Requirements'].sort());
  assert.equal(robe.sockets, 3);
  // Runes and quality come along with the item.
  const got = (name) => opened.find((x) => x.item.name === name).o.r.item;
  assert.deepEqual([got('Grim Corona').socketed.map((s) => s.name.en), got('Grim Corona').quality], [['Perfect Iron Rune'], { value: 20 }]);
  assert.deepEqual([robe.socketed.length, robe.quality], [3, { value: 24 }]);
  assert.deepEqual([got('Demon Clasp').socketed, got('Demon Clasp').quality], [[], undefined]);
  for (const { item, o } of opened) {
    const runes = (rawById.get([...byId].find(([, v]) => v === item)[0]).match(/^Rune: (?!None)/gm) ?? []).length;
    assert.equal(o.r.item.socketed.length, runes, item.name);
  }

  const tagged = openPobItem(
    ['Rarity: RARE', 'Test Thing', 'Warmonger Bow', 'Crafted: true', 'Item Level: 81', 'Sockets: S S', 'Implicits: 1', '{enchant}{rune}40% increased Physical Damage', '{prefix}{range:1}(135-154)% increased Physical Damage', '{prefix}{fractured}{range:1,0}Adds (16-24) to (28-42) Physical Damage', '{suffix}{desecrated}{range:0}+(3-4) to Level of all Projectile Skills', 'Corrupted'].join('\n'),
    all,
  ).r;
  assert.equal(tagged.missed, 0);
  assert.deepEqual([tagged.item.ilvl, tagged.item.sockets, tagged.item.corrupted], [81, 2, true]);
  assert.deepEqual(tagged.item.mods.map((m) => modText(m, 'en')), ['154% increased Physical Damage', 'Adds 24 to 28 Physical Damage', '+3 to Level of all Projectile Skills']);
  assert.deepEqual(tagged.item.mods.map((m) => m.fractured), [false, true, false]);

  assert.equal(openPobItem('Rarity: MAGIC\nBlazing Ruby Ring of the Whelpling\nItem Level: 40\nImplicits: 0', all)?.r.item.base.name, 'Ruby Ring');
  assert.equal(openPobItem('Rarity: MAGIC\nOpaque Ultimate Life Flask of the Medic\nImplicits: 0', all), null, 'flasks have no class');
  assert.ok(isPobItem([...rawById.values()][0]) && !isPobItem('Item Class: Bows\nRarity: Rare'));
  console.log('ok (item do Path of Building no simulador)');
}

// What the menu of My character and the picker of the Craft tab let through, and a jewel of the tree.
{
  const { craftBlock } = await import('../renderer/src/web/my-character/craft-block.ts');
  const { openPobItem } = await import('../renderer/src/web/craft/pob-item.ts');
  const { activeStageFromPobXml } = createRequire(import.meta.url)('../main/src/follow/pob-follow.cjs');
  const why = (slot, rarity, raw = 'x') => craftBlock({ slot, rarity, raw });
  assert.deepEqual([why('weapon', 'rare'), why('body', 'normal'), why('jewel', 'magic')], ['', '', '']);
  assert.deepEqual([why('ring1', 'UNIQUE'), why('jewel', 'unique')], ['character.item.unique', 'character.item.unique']);
  assert.deepEqual([why('flask1', 'magic'), why('charm2', 'unique')], ['character.item.flask', 'character.item.flask']);
  assert.equal(why('helmet', 'rare', ''), 'character.item.jewel', 'no text, nothing to open');

  const all = index.classes.map((c) => JSON.parse(fs.readFileSync(path.join(dataDir, c.slug + '.json'), 'utf8')));
  const stage = activeStageFromPobXml(fs.readFileSync(path.join(root, 'scripts/fixtures/follow/pob-zahduk.xml'), 'utf8'));
  for (const item of [...stage.items, ...stage.jewels.map((j) => j.item)]) assert.equal(!!openPobItem(item.raw, all), !craftBlock(item), item.name);

  const jewel = openPobItem('Rarity: RARE\nTest Eye\nSapphire\nItem Level: 82\nImplicits: 0\n12% increased Spell Damage\n10% increased Mana Regeneration Rate', all);
  assert.deepEqual([jewel?.d.slug, jewel?.r.item.base.name, jewel?.r.item.rarity], ['Sapphire', 'Sapphire', 'rare']);
  assert.deepEqual([jewel.r.item.mods.length, jewel.r.missed], [2, 0], 'the jewel keeps its modifiers');
  console.log('ok (itens do personagem que entram no Craft)');
}

// Sockets drawn on the items of the inventory.
{
  const { socketsOf } = await import('../renderer/src/web/builds/follow/follow-doll-layout.ts');
  assert.deepEqual(socketsOf('Rarity: RARE\nSockets: S S S\nRune: Perfect Iron Rune\nRune: None'), ['Perfect Iron Rune', '', '']);
  assert.deepEqual([socketsOf('Rarity: RARE\nItem Level: 80'), socketsOf(undefined)], [[], []]);
  console.log('ok (soquetes do inventário)');
}

// Card numbers, augments of a copied item and catalyst quality, checked against what the game and Path of Building print.
{
  const { craftProps } = await import('../renderer/src/web/craft/craft-stats.ts');
  const { openPobItem } = await import('../renderer/src/web/craft/pob-item.ts');
  const { parseItems } = createRequire(import.meta.url)('../main/src/pob/pob-build-data.cjs');
  const all = index.classes.map((c) => JSON.parse(fs.readFileSync(path.join(dataDir, c.slug + '.json'), 'utf8')));
  const names = (item) => item.socketed.map((s) => s.name.en);

  const { rawById } = parseItems(fs.readFileSync(path.join(root, 'scripts/fixtures/follow/pob-zahduk.xml'), 'utf8'));
  let checked = 0;
  for (const raw of rawById.values()) {
    const o = openPobItem(raw, all);
    if (!o) continue;
    const props = craftProps(o.r.item, 'en');
    for (const [, label, value] of raw.matchAll(/^(Evasion|Energy Shield|Spirit): (\d+)/gm)) {
      assert.ok(props.includes(`${label === 'Evasion' ? 'Evasion Rating' : label}: ${value}`), `${raw.split('\n')[1]}: ${label} ${value} em ${props.join('; ')}`);
      checked++;
    }
  }
  assert.ok(checked >= 6, 'valores impressos conferidos');

  const behemoth = load('behemoth-suit-rune-res.txt').r.item;
  assert.deepEqual([names(behemoth), behemoth.quality], [['Greater Glacial Rune', 'Greater Glacial Rune'], { value: 20 }]);
  assert.deepEqual(craftProps(behemoth, 'pt').filter((p) => /Evas|Escudo/.test(p)), ['Evasão: 924', 'Escudo de Energia: 293']);
  assert.deepEqual(names(load('snare-trap-cannot-use.txt').r.item), ['Iron Rune', 'Greater Iron Rune']);
  assert.deepEqual(craftProps(load('trarthan-cannon.txt').r.item, 'en').slice(0, 3), ['Physical Damage: 79-170', 'Critical Hit Chance: 5%', 'Attacks per Second: 1.4']);
  assert.equal(load('obliterator-bow.txt').r.item.socketed.length, 2);

  const amulet = openPobItem('Rarity: RARE\nTest Charm\nGold Amulet\nCatalyst: Flesh\nCatalystQuality: 20\nItem Level: 82\nImplicits: 0\n+30 to maximum Life', all);
  assert.deepEqual(amulet.r.item.quality, { kind: 'life', value: 20 });
  // A rune that allows one more suffix lets the fourth one in.
  const suffixes = ['+30% to Lightning Resistance', '+15% to Chaos Resistance', '+30% to Fire Resistance', '+30% to Cold Resistance'].map((l) => `{suffix}${l}`);
  const helm = (runes) => openPobItem(['Rarity: RARE', 'Test Crown', 'Ancestral Tiara', 'Item Level: 82', 'Sockets: S', ...runes, 'Implicits: 0', ...suffixes].join('\n'), all).r;
  assert.deepEqual([helm([]).item.mods.length, helm([]).missed], [3, 1]);
  const extra = helm(["Rune: Serle's Triumph"]);
  assert.deepEqual([extra.item.mods.length, extra.missed, names(extra.item)], [4, 0, ["Serle's Triumph"]]);
  const copy = fs.readFileSync(path.join(root, 'scripts/fixtures/items/breach-ring.txt'), 'utf8').replace(/\r/g, '').replace('--------', '--------\nQuality (Defence Modifiers): +20% (augmented)\n--------');
  const p = parseItem(copy);
  const ring = importCandidates(p, index.classes).map((slug) => importItem(p, JSON.parse(fs.readFileSync(path.join(dataDir, slug + '.json'), 'utf8')))).find(Boolean);
  assert.deepEqual(ring.item.quality, { kind: 'defences', value: 20 });
  console.log('ok (números do cartão, runas do item copiado e catalisador)');
}

// Values above the range, corruption enchantments and modifiers from alloys, runes and Liquid Emotions.
{
  const { openPobItem } = await import('../renderer/src/web/craft/pob-item.ts');
  const all = index.classes.map((c) => JSON.parse(fs.readFileSync(path.join(dataDir, c.slug + '.json'), 'utf8')));
  const pob = (base, lines, implicits = []) => openPobItem(['Rarity: RARE', 'Test Thing', base, 'Item Level: 83', `Implicits: ${implicits.length}`, ...implicits, ...lines].join('\n'), all);
  const texts = (o) => o.r.item.mods.map((m) => [modText(m, 'en'), m.src]);

  const helmet = pob('Ancestral Tiara', ['134% increased Energy Shield', '+48% to Cold Resistance']);
  const divine = apply(helmet.r.item, helmet.d, CURRENCIES.find((m) => m.id === 'divine'), [], () => 0.999);
  assert.deepEqual(divine.item.mods.map((m) => modText(m, 'en')), ['100% increased Energy Shield', '+45% to Cold Resistance'], 'the Divine Orb rolls inside the range again');
  const flux = apply(helmet.r.item, helmet.d, FLUXES.find((m) => m.id === 'flux:fire'), [], () => 0.5);
  assert.equal(modText(flux.added[0], 'en'), '+45% to Fire Resistance', 'a new modifier never starts above its range');

  const corrupted = pob('Vaal Gloves', ['+24% to Fire Resistance', 'Corrupted'], ['{enchant}{rune}64% increased Armour, Evasion and Energy Shield', '{enchant}Damage Penetrates 12% Fire Resistance', '{enchant}20% increased Energy Shield']);
  assert.deepEqual(corrupted.r.item.enchants?.map((m) => modText(m, 'en')), ['Damage Penetrates 12% Fire Resistance', '20% increased Energy Shield']);
  assert.deepEqual([corrupted.r.missed, corrupted.r.item.mods.length, corrupted.r.item.corrupted], [0, 1, true]);
  assert.deepEqual([corrupted.r.left, pob('Gold Amulet', [], ['{enchant}Allocates Paragon']).r.left, pob('Gold Amulet', []).r.left], [1, 1, 0], 'the rune and the anointment are counted apart');
  assert.deepEqual(pob('Gold Amulet', [], ['{range:0.5}(12-20)% increased Rarity of Items found']).r.item.implicitVals, [16]);
  assert.deepEqual([pob('Gold Amulet', [], ['{enchant}Allocates Paragon']).r.item.enchants, pob('Gold Amulet', []).r.missed], [undefined, 0]);

  const boots = pob('Blacksteel Sabatons', ['28% increased Runic Ward', '+15 to Spirit', '21% increased Cooldown Recovery Rate']);
  assert.deepEqual([boots.r.missed, texts(boots)], [0, [['28% increased Runic Ward', 'essence'], ['+15 to Spirit', 'essence'], ['21% increased Cooldown Recovery Rate', 'explicit']]]);
  const gloves = pob('Vaal Gloves', ['44% increased Ignite Magnitude']);
  assert.deepEqual([gloves.r.missed, texts(gloves)], [0, [['44% increased Ignite Magnitude', 'explicit']]]);

  const copied = (cls, base, mods) => {
    const p = parseItem(`Item Class: ${cls}\nRarity: Rare\nTest Thing\n${base}\n--------\nItem Level: 83\n--------\n${mods}`);
    return importCandidates(p, index.classes).map((slug) => importItem(p, all.find((d) => d.slug === slug))).filter(Boolean)[0];
  };
  const game = copied('Boots', 'Blacksteel Sabatons', '{ Crafted Prefix Modifier "Verisium" }\n28(24-30)% increased Runic Ward\n{ Suffix Modifier "of the Magma" (Tier: 2) }\n+38(36-40)% to Fire Resistance\n{ Crafted Suffix Modifier "of the Stars" }\n+15(10-15) to Spirit');
  assert.deepEqual([game.missed, texts({ r: game })], [0, [['28% increased Runic Ward', 'essence'], ['+38% to Fire Resistance', 'explicit'], ['+15 to Spirit', 'essence']]]);
  const jewel = copied('Jewels', 'Ruby', '{ Crafted Suffix Modifier "of Melancholy" (Tier: 1) }\nDebilitate Enemies on Hit while you have an Emerald and a Sapphire socketed in your tree');
  assert.deepEqual([jewel.missed, jewel.item.mods.length], [0, 1]);
  console.log('ok (valor acima da faixa, encantamento, ligas e runas)');
}
