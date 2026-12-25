import type { GenerateResponse, Language, PackageContent } from './schemas';

export const MAX_DESCRIPTION_BYTES = 5000;
export const MAX_TOTAL_HASHTAGS = 60;

export interface StudioFooterConfig {
  credits: string;
  links: string;
  enabled: boolean;
}

export interface ExportPackageOptions {
  primaryLanguage: Language;
  chosenPrimaryIndex?: number;
  chosenSecondaryIndex?: number;
  footer?: StudioFooterConfig;
}

/** Formats hashtags as a space-separated block ready to paste into YouTube Studio. */
export function formatHashtagsBlock(hashtags: readonly string[]): string {
  return hashtags.join(' ');
}

/** Formats search tags as a comma-separated line for YouTube Studio's Tags field. */
export function formatTagsBlock(tags: readonly string[]): string {
  return tags.join(', ');
}

/** Builds the saved studio footer block when enabled and non-empty. */
export function buildStudioFooterBlock(footer?: StudioFooterConfig): string {
  if (!footer || !footer.enabled) return '';
  const parts = [footer.credits.trim(), footer.links.trim()].filter(Boolean);
  return parts.join('\n\n');
}

/** Appends enabled studio footer credits and links to a description. */
export function composeFullDescription(
  description: string,
  footer?: StudioFooterConfig
): string {
  const base = description.trim();
  const footerBlock = buildStudioFooterBlock(footer);
  if (!footerBlock) return base;
  return base ? `${base}\n\n${footerBlock}` : footerBlock;
}

/** Counts UTF-8 bytes using TextEncoder for accurate YouTube 5,000-byte description checks. */
export function countUtf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** Counts hashtag tokens across description/footer text using Unicode-aware word matching. */
export function countHashtagsInText(text: string): number {
  const matches = text.match(/#[\p{L}\p{N}_]+/gu);
  return matches ? matches.length : 0;
}

/** Counts total hashtags when pasting package hashtags alongside the description and footer. */
export function countTotalYouTubeHashtags(
  packageHashtags: readonly string[],
  fullDescription: string
): number {
  return packageHashtags.length + countHashtagsInText(fullDescription);
}

/** Formats one language package as clean YouTube-Studio-ready plain text. */
export function formatPackageForCopy(
  pkg: PackageContent,
  chosenTitleIndex: number = 0,
  footer?: StudioFooterConfig
): string {
  const safeIndex =
    chosenTitleIndex >= 0 && chosenTitleIndex < pkg.titles.length ? chosenTitleIndex : 0;
  const chosenTitle = pkg.titles[safeIndex]?.text ?? '';
  const fullDescription = composeFullDescription(pkg.description, footer);

  return [
    `Title\n${chosenTitle}`,
    `Description\n${fullDescription}`,
    `Hashtags\n${formatHashtagsBlock(pkg.hashtags)}`,
    `Search tags\n${formatTagsBlock(pkg.tags)}`,
    `Thumbnail overlay\n${pkg.thumbnail.overlayText}`,
    `Thumbnail concept\n${pkg.thumbnail.concept}`,
  ].join('\n\n');
}

/** Generates a safe download filename from the chosen title or fallback slug. */
export function buildExportFilename(
  pkg: PackageContent,
  chosenTitleIndex: number,
  ext: 'txt' | 'md'
): string {
  const safeIndex =
    chosenTitleIndex >= 0 && chosenTitleIndex < pkg.titles.length ? chosenTitleIndex : 0;
  const rawTitle = pkg.titles[safeIndex]?.text ?? '';
  const slug = rawTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${slug || 'frameflow-package'}.${ext}`;
}

function formatSectionAsTxt(
  label: string,
  pkg: PackageContent,
  chosenIndex: number,
  footer?: StudioFooterConfig
): string {
  const safeIndex = chosenIndex >= 0 && chosenIndex < pkg.titles.length ? chosenIndex : 0;
  const fullDescription = composeFullDescription(pkg.description, footer);
  const titleLines = pkg.titles.map((t, idx) => {
    const marker = idx === safeIndex ? '[CHOSEN] ' : '         ';
    return `${marker}(${t.hook}) ${t.text}`;
  });

  return [
    `=== ${label} ===`,
    `Titles:\n${titleLines.join('\n')}`,
    `Description (${countUtf8Bytes(fullDescription)} / ${MAX_DESCRIPTION_BYTES} bytes):\n${fullDescription}`,
    `Hashtags:\n${formatHashtagsBlock(pkg.hashtags)}`,
    `Search tags:\n${formatTagsBlock(pkg.tags)}`,
    `Thumbnail overlay:\n${pkg.thumbnail.overlayText}`,
    `Thumbnail concept:\n${pkg.thumbnail.concept}`,
  ].join('\n\n');
}

/** Exports the active package (and secondary language if present) as plain .txt. */
export function formatPackageAsTxt(
  response: GenerateResponse,
  options: ExportPackageOptions
): string {
  const sections = [
    formatSectionAsTxt(
      options.primaryLanguage,
      response.primary,
      options.chosenPrimaryIndex ?? 0,
      options.footer
    ),
  ];

  if (response.secondary) {
    sections.push(
      formatSectionAsTxt(
        response.secondary.language,
        response.secondary.package,
        options.chosenSecondaryIndex ?? 0,
        options.footer
      )
    );
  }

  return `${sections.join('\n\n----------------------------------------\n\n')}\n`;
}

function formatSectionAsMarkdown(
  label: string,
  pkg: PackageContent,
  chosenIndex: number,
  footer?: StudioFooterConfig
): string {
  const safeIndex = chosenIndex >= 0 && chosenIndex < pkg.titles.length ? chosenIndex : 0;
  const fullDescription = composeFullDescription(pkg.description, footer);
  const titleLines = pkg.titles.map((t, idx) => {
    const mark = idx === safeIndex ? '**[Chosen]** ' : '';
    return `- ${mark}**${t.hook}:** ${t.text}`;
  });

  return [
    `## ${label}`,
    `### Titles\n${titleLines.join('\n')}`,
    `### Description (${countUtf8Bytes(fullDescription)} / ${MAX_DESCRIPTION_BYTES} bytes)\n\n${fullDescription}`,
    `### Hashtags\n\n${formatHashtagsBlock(pkg.hashtags)}`,
    `### Search tags\n\n${formatTagsBlock(pkg.tags)}`,
    `### Thumbnail\n\n- **Overlay:** ${pkg.thumbnail.overlayText}\n- **Concept:** ${pkg.thumbnail.concept}`,
  ].join('\n\n');
}

/** Exports the active package (and secondary language if present) as Markdown (.md). */
export function formatPackageAsMarkdown(
  response: GenerateResponse,
  options: ExportPackageOptions
): string {
  const parts = [
    `# FrameFlow AI Release Package`,
    `Model: \`${response.model}\``,
    formatSectionAsMarkdown(
      options.primaryLanguage,
      response.primary,
      options.chosenPrimaryIndex ?? 0,
      options.footer
    ),
  ];

  if (response.secondary) {
    parts.push(
      formatSectionAsMarkdown(
        response.secondary.language,
        response.secondary.package,
        options.chosenSecondaryIndex ?? 0,
        options.footer
      )
    );
  }

  return `${parts.join('\n\n')}\n`;
}
