'use strict';
// The player's account name never reaches the stream: it is hidden in the event itself, so every window and screen is covered.

// The account in the address of a profile, whoever it belongs to: the player's own may not be in the settings.
const PROFILE_LINK = /((?:poe\.ninja|pathofexile2?\.[a-z]+)\/(?:[^\s"\\]{0,200}?\/)??(?:(?:view-)?profile|builds\/[^/\s"\\]+\/character)\/)([^/?\s"\\]+)/gi;
const HAS_SITE = /poe\.ninja|pathofexile/i;
// "Name#1234" as the sites write it in an address.
const SEPARATORS = ['#', '-', '%23'];

// Only what a person reads: class names, addresses and drawings stay as they are.
const READABLE = /"(textContent|value|text|title|placeholder|aria-label)":("(?:[^"\\]|\\.)*")/g;

const accountNames = (cfg) =>
  [cfg?.price?.accountName, cfg?.castles?.account].map((v) => (typeof v === 'string' ? v.trim() : '')).filter((v, i, all) => v.length > 2 && all.indexOf(v) === i);

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const stars = (s) => '*'.repeat(s.length);

function formsOf(name) {
  const [, base, tag] = /^(.+)(?:#|-|%23)(\d{4})$/.exec(name) ?? [];
  if (!tag) return [name];
  const bases = [...new Set([base, encodeURIComponent(base.toWellFormed())])];
  return bases.flatMap((b) => SEPARATORS.map((s) => b + s + tag));
}

function hideNames(text, accounts) {
  const json = HAS_SITE.test(text) ? text.replace(PROFILE_LINK, (_all, address, account) => address + stars(account)) : text;
  const names = accounts.flatMap(formsOf);
  const low = json.toLowerCase();
  if (!names.some((n) => low.includes(JSON.stringify(n.toLowerCase()).slice(1, -1)))) return json;
  // The longest first: "Name#1234" before "Name".
  const list = [...names].sort((a, b) => b.length - a.length).map(escapeRegExp).join('|');
  const rx = new RegExp(`(?:(?<![\\p{L}\\p{N}_])|(?<=%[0-9a-f]{2}))(?:${list})(?![\\p{L}\\p{N}_])`, 'giu');
  return json.replace(READABLE, (_all, key, text) => `"${key}":${JSON.stringify(JSON.parse(text).replace(rx, stars))}`);
}

module.exports = { accountNames, hideNames };
