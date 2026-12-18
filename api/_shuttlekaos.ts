import { z } from 'zod';

import { intlLocale, LOCALE_META, type Locale } from '../src/i18n/locales.js';
import { supabaseRpc } from './_supabase.js';

export const SHUTTLEKAOS_IMAGE_PATH = '/og-shuttlekaos.jpg';

const BRAND = 'ShuttleKaos';
const HOME_PATH = '/shuttlekaos';
const SESSION_PATH = /^\/shuttlekaos\/([^/]+)$/;
const MAX_WINNERS = 2;
const TIME_ZONE = 'Europe/Oslo';
const START: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: TIME_ZONE,
};

const Status = z.enum(['open', 'running', 'finished', 'canceled']);

const Round = z.object({ matches: z.array(z.object({ games: z.array(z.unknown()).catch([]) })).catch([]) });

const Session = z.object({
  title: z.string().trim().catch(''),
  status: Status,
  isPublic: z.boolean().catch(false),
  players: z.array(z.object({ id: z.string(), name: z.string().trim() })).catch([]),
  rounds: z.array(Round).catch([]),
  location: z.object({ name: z.string().trim() }).nullish().catch(null),
  scheduledAt: z.iso.datetime({ offset: true }).nullish().catch(null),
  leaders: z.array(z.string()).catch([]),
});
type Session = z.infer<typeof Session>;

const Reply = z.object({ session: Session.nullable().catch(null) }).nullable();

type Copy = {
  about: string;
  comma: string;
  stop: string;
  gap: string;
  others: string;
  players: (count: number) => string;
  rounds: (count: number) => string;
  round: (number: number) => string;
  at: (text: string, hall: string) => string;
  won: (names: string, count: number) => string;
  final: string;
  live: (text: string) => string;
  open: string;
  soFar: (players: string) => string;
};

const counted = (locale: Locale, one: string, other: string) => {
  const rules = new Intl.PluralRules(LOCALE_META[locale].intl);
  return (count: number) => `${count} ${rules.select(count) === 'one' ? one : other}`;
};

const WESTERN = {
  comma: ', ',
  stop: '.',
  gap: ' ',
  at: (text: string, hall: string) => `${text}, ${hall}`,
};

const COPY: Record<Locale, Copy> = {
  nb: {
    ...WESTERN,
    about: 'Americano og Mexicano, uten penn og papir.',
    others: 'flere',
    players: counted('nb', 'spiller', 'spillere'),
    rounds: counted('nb', 'runde', 'runder'),
    round: (number) => `runde ${number}`,
    won: (names) => `${names} vant`,
    final: 'Sluttresultat',
    live: (text) => `Pågår nå: ${text}`,
    open: 'Åpen for påmelding',
    soFar: (players) => `${players} så langt`,
  },
  en: {
    ...WESTERN,
    about: 'Americano and Mexicano, without the paper and pens.',
    others: 'others',
    players: counted('en', 'player', 'players'),
    rounds: counted('en', 'round', 'rounds'),
    round: (number) => `round ${number}`,
    at: (text, hall) => `${text} at ${hall}`,
    won: (names) => `Won by ${names}`,
    final: 'Final results',
    live: (text) => `Live now: ${text}`,
    open: 'Open to join',
    soFar: (players) => `${players} so far`,
  },
  sv: {
    ...WESTERN,
    about: 'Americano och Mexicano, utan papper och penna.',
    others: 'fler',
    players: counted('sv', 'spelare', 'spelare'),
    rounds: counted('sv', 'omgång', 'omgångar'),
    round: (number) => `omgång ${number}`,
    won: (names) => `${names} vann`,
    final: 'Slutresultat',
    live: (text) => `Pågår nu: ${text}`,
    open: 'Öppet för anmälan',
    soFar: (players) => `${players} hittills`,
  },
  da: {
    ...WESTERN,
    about: 'Americano og Mexicano, uden papir og kuglepen.',
    others: 'flere',
    players: counted('da', 'spiller', 'spillere'),
    rounds: counted('da', 'runde', 'runder'),
    round: (number) => `runde ${number}`,
    won: (names) => `${names} vandt`,
    final: 'Slutresultat',
    live: (text) => `I gang nu: ${text}`,
    open: 'Åben for tilmelding',
    soFar: (players) => `${players} indtil videre`,
  },
  fi: {
    ...WESTERN,
    about: 'Americano ja Mexicano ilman kyniä ja papereita.',
    others: 'muut',
    players: counted('fi', 'pelaaja', 'pelaajaa'),
    rounds: counted('fi', 'kierros', 'kierrosta'),
    round: (number) => `kierros ${number}`,
    won: (names, count) => (count === 1 ? `Voittaja: ${names}` : `Voittajat: ${names}`),
    final: 'Lopputulokset',
    live: (text) => `Käynnissä nyt: ${text}`,
    open: 'Ilmoittautuminen auki',
    soFar: (players) => `Mukana jo ${players}`,
  },
  is: {
    ...WESTERN,
    about: 'Americano og Mexicano, án blaðs og penna.',
    others: 'fleiri',
    players: counted('is', 'leikmaður', 'leikmenn'),
    rounds: counted('is', 'umferð', 'umferðir'),
    round: (number) => `umferð ${number}`,
    won: (names, count) => (count === 1 ? `Sigurvegari: ${names}` : `Sigurvegarar: ${names}`),
    final: 'Lokaúrslit',
    live: (text) => `Í gangi núna: ${text}`,
    open: 'Opið fyrir skráningu',
    soFar: (players) => `${players} hingað til`,
  },
  zh: {
    about: 'Americano 和 Mexicano，不用纸笔。',
    comma: '，',
    stop: '。',
    gap: '',
    others: '其他人',
    players: (count) => `${count}人`,
    rounds: (count) => `${count}轮`,
    round: (number) => `第${number}轮`,
    at: (text, hall) => `${text}，${hall}`,
    won: (names) => `冠军：${names}`,
    final: '最终结果',
    live: (text) => `正在进行：${text}`,
    open: '可报名',
    soFar: (players) => `已有${players}`,
  },
};

const isText = (text: string | null | undefined): text is string => Boolean(text);

const sentences = (copy: Copy, parts: string[]) =>
  parts.map((part) => (part.endsWith(copy.stop) ? part : `${part}${copy.stop}`)).join(copy.gap);

const winners = (session: Session, locale: Locale) => {
  const copy = COPY[locale];
  const names = new Map(session.players.map((player) => [player.id, player.name]));
  const found = session.leaders.map((id) => names.get(id)).filter(isText);
  if (found.length === 0) return null;
  const shown = found.length > MAX_WINNERS ? [...found.slice(0, MAX_WINNERS), copy.others] : found;
  const list = new Intl.ListFormat(LOCALE_META[locale].intl, { type: 'conjunction' });
  return copy.won(list.format(shown), found.length);
};

const sessionDescription = (session: Session, locale: Locale) => {
  const copy = COPY[locale];
  const hall = session.location?.name;
  const at = (text: string) => (hall ? copy.at(text, hall) : text);
  const count = session.players.length;

  if (session.status === Status.enum.finished) {
    const played = session.rounds.filter((round) => round.matches.some((match) => match.games.length > 0)).length;
    const facts = [copy.players(count), played > 0 ? copy.rounds(played) : null].filter(isText).join(copy.comma);
    return sentences(copy, [winners(session, locale) ?? copy.final, at(facts)]);
  }
  if (session.status === Status.enum.running) {
    const facts = [copy.round(session.rounds.length), copy.players(count)].join(copy.comma);
    return sentences(copy, [copy.live(at(facts))]);
  }
  const start = session.scheduledAt
    ? new Intl.DateTimeFormat(intlLocale(locale), START).format(new Date(session.scheduledAt))
    : null;
  const [first, ...rest] = [start, count > 0 ? copy.soFar(copy.players(count)) : null].filter(isText);
  if (!first) return sentences(copy, [at(copy.open)]);
  return sentences(copy, [copy.open, at(first), ...rest]);
};

const fetchSession = async (code: string) => {
  const response = await supabaseRpc('shuttlekaos_session', { p_code: code });
  if (!response?.ok) return null;
  return Reply.parse(await response.json())?.session ?? null;
};

export const shuttleKaosPreview = async (path: string, locale: Locale) => {
  if (path !== HOME_PATH && !path.startsWith(`${HOME_PATH}/`)) return null;
  const code = SESSION_PATH.exec(path)?.at(1);
  const session = code ? await fetchSession(code).catch(() => null) : null;
  if (!session?.isPublic || session.status === Status.enum.canceled) {
    return { title: BRAND, description: COPY[locale].about };
  }
  return { title: session.title || BRAND, description: sessionDescription(session, locale) };
};
