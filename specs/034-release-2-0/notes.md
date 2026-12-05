# 034 notes — release steps as they happened

## 2.0.0-rc.1 published (T051), 2026-12-05

- At the owner's request, the assistant created the GitHub Release `v2.0.0-rc.1`, marked as a prerelease, on `main` at 8e61668 (#78 and #79 merged):
  https://github.com/ambystechcom/AmbyKit/releases/tag/v2.0.0-rc.1
- `publish.yml` run https://github.com/ambystechcom/AmbyKit/actions/runs/47485085059: the tag matched `package.json`, then typecheck,
  tests and build ran; it published with `npm publish --access public --tag next` and a signed provenance statement
  (https://search.sigstore.dev/?logIndex=4265929183).
- `npm view @ambystech/ambykit dist-tags` → `{ latest: '1.6.0', next: '2.0.0-rc.1' }` (the `next` tag took a few minutes to appear);
  `npm view @ambystech/ambykit version` → 1.6.0, so an install without a tag still gets 1.x.
- A fresh `npm install @ambystech/ambykit@next` in an empty directory: `ambykit --version` prints 2.0.0-rc.1 and
  `ambykit migrate --help` exists.
- Gate C5 is filled from the candidate's CI run (#79). T042 stays open until it is checked again on `release/2.0.0`.
