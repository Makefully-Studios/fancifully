import { isEpubZip } from './loadEpub.js';
import { findZipEntry, type ZipEntries } from './zipArchive.js';

/** Sidecar story for dual-use EPUB packages (shared Images/Fonts under OEBPS). */
export const FANCI_EPUB_SIDECAR = 'OEBPS/fancifully/story.json';

/** True when the zip is an EPUB that also carries a Fancifully sidecar. */
export function isFancifullyEpubZip(entries: ZipEntries): boolean {
  return Boolean(isEpubZip(entries) && findZipEntry(entries, FANCI_EPUB_SIDECAR));
}
