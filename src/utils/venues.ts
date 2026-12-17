type Named = { name: string };

const NORDIC_LETTERS = /[øæ]/g;
const ASCII_LETTER: Record<string, string> = { ø: 'o', æ: 'ae' };
const MARKS = /\p{M}/gu;

const plainName = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(NORDIC_LETTERS, (letter) => ASCII_LETTER[letter] ?? letter)
    .normalize('NFD')
    .replace(MARKS, '');

export const isSameVenue = (a: Named | undefined, b: Named | undefined) =>
  Boolean(a && b && plainName(a.name) === plainName(b.name));
