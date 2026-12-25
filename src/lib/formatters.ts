import type { PackageContent } from './schemas';

/** Formats hashtags as a space-separated block ready to paste into YouTube Studio. */
export function formatHashtagsBlock(hashtags: readonly string[]): string {
  return hashtags.join(' ');
}

/** Formats search tags as a comma-separated line for YouTube Studio's Tags field. */
export function formatTagsBlock(tags: readonly string[]): string {
  return tags.join(', ');
}

/** Formats the complete release package as clean YouTube-Studio-ready plain text. */
export function formatPackageForCopy(pkg: PackageContent, chosenTitleIndex: number = 0): string {
  const safeIndex =
    chosenTitleIndex >= 0 && chosenTitleIndex < pkg.titles.length ? chosenTitleIndex : 0;
  const chosenTitle = pkg.titles[safeIndex]?.text ?? '';

  return [
    `Title\n${chosenTitle}`,
    `Description\n${pkg.description}`,
    `Hashtags\n${formatHashtagsBlock(pkg.hashtags)}`,
    `Search tags\n${formatTagsBlock(pkg.tags)}`,
    `Thumbnail overlay\n${pkg.thumbnail.overlayText}`,
    `Thumbnail concept\n${pkg.thumbnail.concept}`,
  ].join('\n\n');
}
