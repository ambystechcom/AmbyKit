# Security Policy

## Supported versions

AmbyKit follows semantic versioning. Security fixes land on the latest minor release.

| Version | Supported |
| ------- | --------- |
| 2.0.x   | ✅        |
| < 2.0   | ❌        |

On 1.x? Upgrade to 2.0: [Upgrade a 1.x project to 2.0](./docs/migration.md#upgrade-a-1x-project-to-20). The official
plugins in `plugins/` (such as `@ambystech/ambykit-emitter-antigravity`) are supported in their latest release.

## Reporting a vulnerability

**Do not open a public issue for a security problem.**

Report it privately through
[GitHub Security Advisories](https://github.com/ambystechcom/AmbyKit/security/advisories/new), or by
email to **security@ambystech.com**.

Please include:

- the version of AmbyKit (`ambykit --version`) and your Node version,
- what an attacker could do with it,
- steps to reproduce, ideally a minimal project.

You can expect an acknowledgement within 5 business days and an assessment within 10. If the report
is confirmed, we will agree a disclosure timeline with you and credit you in the advisory unless you
prefer otherwise.

## Scope

AmbyKit is a CLI that reads and writes files in your project and installs prompt/rules files for AI
coding assistants. Things we consider in scope:

- path traversal or writes outside the project directory,
- code execution triggered by parsing a template, spec, or config file,
- supply-chain issues in the published npm packages (`@ambystech/ambykit` and the official plugins),
- AmbyKit loading a plugin that is not listed in `.amby/config.json` or not at its exact pinned version,
  or a plugin's project files landing outside the project ([plugin trust](./docs/plugin-trust.md)),
- `ambykit run` letting a lane run a command outside `fleet.allowedCommands`, or starting work without `--yes`,
- `ambykit sync` writing a user-level file without `--include-user`.

Out of scope: the behaviour of the AI assistants themselves, prompt-injection content that a user
deliberately places in their own spec files, and what a plugin you listed does when it runs: a plugin
is code with your permissions and there is no sandbox, so report its behaviour to its author (for an
official plugin, report it here).
