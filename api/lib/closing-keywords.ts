/**
 * Detect whether a PR body contains same-repository closing keyword syntax.
 *
 * Supported forms:
 * - Fixes #123
 * - Closes owner/repo#123
 * - Resolves https://github.com/owner/repo/issues/123
 */

interface RepositoryRef {
  owner: string;
  repo: string;
}

const CLOSING_KEYWORD_PATTERN =
  /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\b\s*:?\s+([^\s]+)/gi;

function stripTrailingPunctuation(token: string): string {
  return token.replace(/[),.;:!?"'`”]+$/, "");
}

function stripMarkdownCode(
  body: string,
  options?: { stripCode?: boolean; stripQuotedText?: boolean }
): string {
  const withoutCode = options?.stripCode
    ? body
        // Remove fenced code blocks (```...``` and ~~~...~~~)
        .replace(/```[\s\S]*?```/g, " ")
        .replace(/~~~[\s\S]*?~~~/g, " ")
        // Remove inline code spans (`...`)
        .replace(/`[^`]*`/g, " ")
    : body;

  if (!options?.stripQuotedText) {
    return withoutCode;
  }

  return withoutCode
    // Remove quoted example text such as "Closes #123".
    .replace(/"[^"\n]*"/g, " ")
    .replace(/“[^”\n]*”/g, " ");
}

/**
 * Issue numbers extracted from same-repo closing keyword references in a PR body.
 */
function extractSameRepoClosingRefNumbers(
  body: string,
  repository: RepositoryRef,
  options?: { stripCode?: boolean; stripQuotedText?: boolean }
): Set<number> {
  const searchableBody = stripMarkdownCode(body, options);
  const matchedIssueNumbers = new Set<number>();
  const normalizedOwner = repository.owner.toLowerCase();
  const normalizedRepo = repository.repo.toLowerCase();
  const closingKeywordPattern = new RegExp(CLOSING_KEYWORD_PATTERN);

  for (const match of searchableBody.matchAll(closingKeywordPattern)) {
    const rawTarget = match[1];
    if (!rawTarget) continue;

    const target = stripTrailingPunctuation(rawTarget);

    const simpleMatch = target.match(/^#(\d+)$/);
    if (simpleMatch) {
      matchedIssueNumbers.add(parseInt(simpleMatch[1], 10));
      continue;
    }

    const qualifiedMatch = target.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)#(\d+)$/);
    if (qualifiedMatch) {
      const [, owner, repo, issueNumber] = qualifiedMatch;
      if (
        owner.toLowerCase() === normalizedOwner &&
        repo.toLowerCase() === normalizedRepo
      ) {
        matchedIssueNumbers.add(parseInt(issueNumber, 10));
      }
      continue;
    }

    const urlMatch = target.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/issues\/(\d+)$/i);
    if (urlMatch) {
      const [, owner, repo, issueNumber] = urlMatch;
      if (
        owner.toLowerCase() === normalizedOwner &&
        repo.toLowerCase() === normalizedRepo
      ) {
        matchedIssueNumbers.add(parseInt(issueNumber, 10));
      }
    }
  }

  return matchedIssueNumbers;
}

/**
 * Filter linked issues to those with a confirmed same-repo closing reference
 * in the PR body outside code spans and quoted example text.
 *
 * When the raw body contains same-repo closing syntax at all, the local parser
 * becomes authoritative so GitHub-linked issues only survive if they are still
 * confirmed after stripping example text.
 */
export function filterToConfirmedClosingRefs<T extends { number: number }>(
  linkedIssues: T[] | null | undefined,
  prBody: string | null | undefined,
  repository: RepositoryRef
): T[] {
  if (!linkedIssues?.length || !prBody) {
    return linkedIssues ?? [];
  }

  const rawRefs = extractSameRepoClosingRefNumbers(prBody, repository);
  if (rawRefs.size === 0) {
    return linkedIssues;
  }

  const confirmed = extractSameRepoClosingRefNumbers(prBody, repository, {
    stripCode: true,
    stripQuotedText: true,
  });

  return linkedIssues.filter((issue) => confirmed.has(issue.number));
}

export function hasSameRepoClosingKeywordRef(body: string | null | undefined, repository: RepositoryRef): boolean {
  if (!body) {
    return false;
  }

  return extractSameRepoClosingRefNumbers(body, repository, {
    stripCode: true,
    stripQuotedText: true,
  }).size > 0;
}
