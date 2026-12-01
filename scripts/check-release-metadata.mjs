// Fails fast when a package is not ready for npm provenance: the registry
// verifies that `repository.url` matches the GitHub repo that built the package.
import { readFileSync } from 'node:fs';

const manifests = [
  'packages/structures/package.json',
  'packages/structures-angular/package.json',
];

const missing = manifests.filter((path) => {
  const { repository } = JSON.parse(readFileSync(path, 'utf8'));
  const url = typeof repository === 'string' ? repository : repository?.url;
  return !url;
});

if (missing.length > 0) {
  console.error(
    `Release aborted: "repository.url" is missing in ${missing.join(', ')}.\n` +
      'npm provenance requires it to match the GitHub repository. ' +
      'See the release checklist in CONTRIBUTING.md.',
  );
  process.exit(1);
}
