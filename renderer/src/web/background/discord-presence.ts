// What the Discord profile shows. Pure: tested by `npm run test:discord`.
import type { DiscordPresence } from '../../../../ipc/types';

export interface HeroClassNames {
  en: string;
  pt: string;
  ascendancies: readonly { en: string; pt: string }[];
}

export interface HeroMatch {
  // Base class in English: the image name comes from it.
  base: string;
  // Both in English; '' while not ascended.
  ascendancy: string;
}

// The level-up line has the class or the ascendancy, in the game's language (English and Portuguese are known).
export function findHero(heroes: readonly HeroClassNames[], written: string): HeroMatch | null {
  const is = (n: { en: string; pt: string }) => n.en === written || n.pt === written;
  for (const c of heroes) {
    if (is(c)) return { base: c.en, ascendancy: '' };
    const a = c.ascendancies.find(is);
    if (a) return { base: c.en, ascendancy: a.en };
  }
  return null;
}

export interface PresenceInput {
  atLogin: boolean;
  character: string;
  level: number | null;
  // Already in the player's language: "Witch" or "Blood Mage (Witch)".
  classLabel: string;
  // English ascendancy (or class, while not ascended), for the image; '' = not recognized.
  classArt: string;
  area: { kind: 'map' | 'hideout' | 'town' | 'other'; name: string; level: number | null; act: number | null } | null;
}

type Translate = (key: string, params?: Record<string, string | number>) => string;

const LOGO = 'app_logo';

export function classImage(name: string): string {
  return name ? `class_${name.toLowerCase().replace(/[^a-z]/g, '')}` : LOGO;
}

function areaLine(area: PresenceInput['area'], t: Translate): string {
  if (!area) return '';
  if (area.kind === 'hideout') return t('discord.hideout');
  const name = area.name || t('discord.exploring');
  if (area.kind === 'town') return name;
  if (area.act) return t('discord.area.act', { area: name, act: area.act });
  return area.level ? t('discord.area.level', { area: name, level: area.level }) : name;
}

export function buildPresence(input: PresenceInput, t: Translate): DiscordPresence | null {
  // The character shown is still the one left behind: nothing of it is published on this screen.
  if (input.atLogin) return { state: t('discord.login'), largeImage: LOGO, largeText: 'Guia do Exilado' };
  const state = areaLine(input.area, t);
  if (!state) return null;
  const who = [input.character, input.level ? t('discord.level', { level: input.level }) : ''].filter(Boolean).join(' · ');
  const image = classImage(input.classArt);
  return {
    details: who || undefined,
    state,
    largeImage: image,
    largeText: input.classLabel || 'Guia do Exilado',
    ...(image !== LOGO ? { smallImage: LOGO, smallText: 'Guia do Exilado' } : {}),
  };
}
