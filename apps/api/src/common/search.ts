import { and, ilike, or, sql, type SQL, type SQLWrapper } from 'drizzle-orm';

/**
 * The locale of the database is up to its operator, and with the common `C` locale
 * PostgreSQL knows letters only from A to Z. Names need these explicit rules.
 */
const ignoringCase = (text: SQLWrapper) => sql`${text} collate "pg_c_utf8"`;
export const alphabetical = (text: SQLWrapper) => sql`${text} collate "und-x-icu"`;

const SEPARATORS = /[\s-]/g;
const withoutSeparators = (text: SQLWrapper) =>
  sql`regexp_replace(${text}, '[[:space:]-]', '', 'g')`;

const contains = (text: SQLWrapper, part: string) =>
  ilike(ignoringCase(text), `%${part.replace(/[\\%_]/g, '\\$&')}%`);

/** Matches if one of the texts contains the search term. */
export const anyContains = (texts: readonly SQLWrapper[], term: string) =>
  or(...texts.map((text) => contains(text, term)));

/**
 * Matches if each word appears in one of the texts. `plate` is compared without spaces and
 * hyphens, because people write plates in many ways.
 */
export function everyWordMatches(
  search: string,
  { texts, plate }: { texts: readonly SQLWrapper[]; plate: SQLWrapper },
): SQL | undefined {
  const words = search.split(/\s+/).filter((word) => word !== '');
  return and(
    ...words.map((word) => {
      const plateWord = word.replace(SEPARATORS, '');
      return or(
        anyContains(texts, word),
        plateWord === '' ? undefined : contains(withoutSeparators(plate), plateWord),
      );
    }),
  );
}
