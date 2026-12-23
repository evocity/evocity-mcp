module.exports = ({ z, read, limit, settings, get }) => {
  const github = path =>
    get('https://api.github.com/repos/' + settings.GITHUB_REPO + path, settings.GITHUB_TOKEN);

  read('github_commits', 'List recent commits on the default branch', { limit },
    async ({ limit }) => (await github('/commits?per_page=' + limit))
      .map(({ sha, commit, html_url }) => ({ sha, message: commit.message, url: html_url })));

  read('github_issues', 'List open issues and pull requests', { limit },
    async ({ limit }) => (await github('/issues?state=open&per_page=' + limit))
      .map(({ number, title, html_url }) => ({ number, title, url: html_url })));

  read('github_contents', 'List a directory or read a small UTF-8 file', {
    path: z.string().max(500).default('').refine(path => !path ||
      path.split('/').every(part => part && part !== '.' && part !== '..' && !part.includes('\\')))
  }, async ({ path }) => {
    const result = await github('/contents/' + path.split('/').map(encodeURIComponent).join('/'));
    if (Array.isArray(result)) return result.map(({ path, type }) => ({ path, type }));
    if (result.encoding !== 'base64') throw Error('Unsupported file');
    return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(result.content, 'base64'));
  });
};