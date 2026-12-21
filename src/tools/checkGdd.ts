/**
 * check-gdd: a small command-line program that checks files with Brikstep's own parser, for AI
 * assistants (and people) editing Brikstep files outside the extension. It is bundled into one
 * plain JavaScript file (out/tools/check-gdd.js, see esbuild.mjs) that Brikstep copies into the
 * skills it writes (see src/skills/skillTexts.ts). It needs only Node.js.
 *
 *   node check-gdd.js game.gdd.md                  checks a design document
 *   node check-gdd.js game.import-....merge.json   checks a merge proposal: that every proposed
 *                                                  value can be read, and that applying it to its
 *                                                  design document gives a valid document
 *
 * It prints "OK: ..." for a good file and "file:line: problem" otherwise, and exits with code 1
 * when any file has a problem.
 */

import { readFileSync, existsSync } from 'fs';
import { dirname, join } from 'path';
import { parseGdd } from '../gdd/markdown';
import { readProposal, applyProposal } from '../gdd/mergeProposal';
import { GddParseError } from '../errors';
import { GDD_SECTIONS } from '../model/fields';

/** Checks one file and returns the lines to print and whether it is fine. */
export function checkFile(path: string, read: (p: string) => string = p => readFileSync(p, 'utf8'), exists: (p: string) => boolean = existsSync): { ok: boolean; lines: string[] } {
  let text: string;
  try {
    text = read(path);
  } catch (error) {
    return { ok: false, lines: [`${path}: cannot be read (${(error as Error).message})`] };
  }
  try {
    if (path.endsWith('.json')) {
      const proposal = readProposal(text);
      if (proposal.applied) {
        return { ok: true, lines: [`OK: ${path} is a merge proposal that was already applied on ${proposal.applied}; it is no longer used.`] };
      }
      const gddPath = join(dirname(path), proposal.document);
      if (!exists(gddPath)) {
        return { ok: false, lines: [`${path}: its design document ${proposal.document} is not in the same folder`] };
      }
      const doc = parseGdd(read(gddPath));
      const changes = applyProposal(doc, proposal);
      return { ok: true, lines: [`OK: ${path} can be applied; it changes ${changes.length} of ${proposal.sections.length} parts of ${proposal.document}.`] };
    }
    const doc = parseGdd(text);
    // Unknown "## " sections are kept as extra text at the end, which is allowed. But one that is
    // nearly the name of a Brikstep section is almost always a typo whose content would be lost
    // from its real section, so that is reported as a problem.
    const known = GDD_SECTIONS.map(s => s.heading);
    const typos = (doc.extraSections ?? []).map(section => section.split('\n')[0].replace(/^#+\s*/, '').trim())
      .map(heading => ({ heading, match: known.find(k => looksLike(heading, k)) }))
      .filter(t => t.match);
    if (typos.length > 0) {
      const lineOf = (heading: string) => text.split(/\r?\n/).findIndex(l => l.replace(/^#+\s*/, '').trim() === heading) + 1;
      return { ok: false, lines: typos.map(t => `${path}:${lineOf(t.heading)}: "## ${t.heading}" is not a Brikstep section, so its text would be kept apart at the end of the document. Did you mean "## ${t.match}"?`) };
    }
    return { ok: true, lines: [`OK: ${path} ("${doc.name || 'no name yet'}", ${doc.levels.length} levels, ${doc.entities.length} entities, ${doc.events.length} events, ${doc.quests.filter(q => q.parentId).length} quests${doc.extraSections?.length ? `, ${doc.extraSections.length} extra sections` : ''}).`] };
  } catch (error) {
    const line = error instanceof GddParseError && error.line ? `:${error.line}` : '';
    return { ok: false, lines: [`${path}${line}: ${(error as Error).message}`] };
  }
}

/** True when two headings differ only by a small typo (at most two letters, ignoring case). */
function looksLike(a: string, b: string): boolean {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  if (x === y || Math.abs(x.length - y.length) > 2) { return false; }
  // Edit distance: how many letters must be added, removed or changed to turn x into y.
  let previous = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const current = [i];
    for (let j = 1; j <= y.length; j++) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[y.length] <= 2;
}

/** Runs when started from the command line (not when a test imports this file). */
if (require.main === module) {
  const files = process.argv.slice(2);
  if (files.length === 0) {
    console.log('Usage: node check-gdd.js <file.gdd.md | file.merge.json> ...');
    process.exit(2);
  }
  let allOk = true;
  for (const file of files) {
    const result = checkFile(file);
    result.lines.forEach(l => (result.ok ? console.log(l) : console.error(l)));
    allOk = allOk && result.ok;
  }
  process.exit(allOk ? 0 : 1);
}
