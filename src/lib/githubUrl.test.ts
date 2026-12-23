import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeGitHubRepoUrl, parseGitHubRepoUrl } from './githubUrl';

test('parseGitHubRepoUrl accepts standard and messy mobile GitHub URLs', () => {
  assert.deepEqual(parseGitHubRepoUrl('https://github.com/javadi2810/MasirSaz.git'), {
    owner: 'javadi2810',
    repo: 'MasirSaz',
    url: 'https://github.com/javadi2810/MasirSaz.git',
  });

  // Mobile keyboard auto-capitalization + trailing slash + query string
  assert.deepEqual(
    parseGitHubRepoUrl('  Https://Github.com/javadi2810/MasirSaz/tree/main?tab=readme-ov-file#top\u200c '),
    {
      owner: 'javadi2810',
      repo: 'MasirSaz',
      url: 'https://github.com/javadi2810/MasirSaz.git',
    }
  );

  // http, www, m.github.com, missing protocol
  assert.equal(
    normalizeGitHubRepoUrl('http://m.github.com/owner/repo'),
    'https://github.com/owner/repo.git'
  );
  assert.equal(
    normalizeGitHubRepoUrl('www.github.com/owner/repo/'),
    'https://github.com/owner/repo.git'
  );
  assert.equal(
    normalizeGitHubRepoUrl('github.com/owner/repo'),
    'https://github.com/owner/repo.git'
  );

  // Terminal paste and SSH / shorthand
  assert.equal(
    normalizeGitHubRepoUrl('git clone https://github.com/owner/repo.git'),
    'https://github.com/owner/repo.git'
  );
  assert.equal(
    normalizeGitHubRepoUrl('git clone --depth 1 https://github.com/owner/repo'),
    'https://github.com/owner/repo.git'
  );
  assert.equal(
    normalizeGitHubRepoUrl('git@github.com:owner/repo.git'),
    'https://github.com/owner/repo.git'
  );
  assert.equal(
    normalizeGitHubRepoUrl('ssh://git@github.com/owner/repo.git'),
    'https://github.com/owner/repo.git'
  );
  assert.equal(
    normalizeGitHubRepoUrl('git://github.com/owner/repo.git'),
    'https://github.com/owner/repo.git'
  );
  assert.equal(
    normalizeGitHubRepoUrl('javadi2810/MasirSaz'),
    'https://github.com/javadi2810/MasirSaz.git'
  );

  // Mobile share sheet text, trailing punctuation, markdown links, smart quotes, NBSP, fullwidth chars, api.github.com
  assert.equal(
    normalizeGitHubRepoUrl('Check out this repo: https://github.com/javadi2810/MasirSaz.'),
    'https://github.com/javadi2810/MasirSaz.git'
  );
  assert.equal(
    normalizeGitHubRepoUrl('«https://github.com/javadi2810/MasirSaz،»'),
    'https://github.com/javadi2810/MasirSaz.git'
  );
  assert.equal(
    normalizeGitHubRepoUrl('[MasirSaz](https://github.com/javadi2810/MasirSaz)'),
    'https://github.com/javadi2810/MasirSaz.git'
  );
  assert.equal(
    normalizeGitHubRepoUrl('\u00A0https://github.com/javadi2810/MasirSaz)\u200f'),
    'https://github.com/javadi2810/MasirSaz.git'
  );
  assert.equal(
    normalizeGitHubRepoUrl('https：//github.com／javadi2810／MasirSaz'),
    'https://github.com/javadi2810/MasirSaz.git'
  );
  assert.equal(
    normalizeGitHubRepoUrl('https://api.github.com/repos/javadi2810/MasirSaz'),
    'https://github.com/javadi2810/MasirSaz.git'
  );
});

test('parseGitHubRepoUrl rejects non-GitHub hosts and traversal segments', () => {
  assert.equal(parseGitHubRepoUrl('https://evil.com/owner/repo'), null);
  assert.equal(parseGitHubRepoUrl('https://github.com.evil.com/owner/repo'), null);
  assert.equal(parseGitHubRepoUrl('https://github.com/../repo'), null);
  assert.equal(parseGitHubRepoUrl('https://github.com/owner/..'), null);
  assert.equal(parseGitHubRepoUrl('https://github.com/onlyowner'), null);
  assert.equal(parseGitHubRepoUrl('https://api.github.com/users/javadi2810'), null);
  assert.equal(parseGitHubRepoUrl(''), null);
});
