import { homedir } from "node:os";
import { BaseCommand, flag, type CliOptions } from "./base-command.js";
import { listBackups, planRestore, restoreLatestBackup } from "./io/fsops.js";

/**
 * Recover an agent-doc file that a brownfield init/update modified, from the timestamped backups
 * AmbyKit writes under `.amby/backups/` (US-4 / SC-005). With no argument it lists what can be
 * restored; with a file path it restores that file's most recent backup.
 */
export class RestoreCommand extends BaseCommand {
  readonly name = "restore";
  readonly summary = "Restore an agent-doc file from its pre-modification backup.";
  readonly usage = "ambykit restore [file] [--user]   # no file → list available backups";

  protected async execute(opts: CliOptions): Promise<number> {
    const user = flag(opts, "user");
    const root = user ? homedir() : this.projectRoot(opts.cwd);
    const location = user ? "~/.ambykit/user-backups/" : ".amby/backups/";
    const target = opts.positionals[0];
    const backups = listBackups(root, user);

    if (backups.length === 0) {
      // Listing nothing is a fine answer; a restore that cannot happen is a failure a script must see (B12).
      if (target) {
        this.error(`No backup found for '${target}': there are no backups under ${location}. Nothing was restored.`);
        return 1;
      }
      this.warn(`No backups found under ${location}.`);
      return 0;
    }

    if (!target) {
      this.info("Backups available to restore (newest first):");
      // One line per original file, showing its most recent backup.
      const seen = new Set<string>();
      for (const b of backups) {
        if (seen.has(b.original)) continue;
        seen.add(b.original);
        this.info(`  ${b.original}  ←  ${b.backup}`);
      }
      this.info(`Run ambykit restore ${user ? "--user " : ""}<file> to restore one.`);
      return 0;
    }

    if (this.dryRun) {
      const latest = planRestore(root, target, backups);
      if (!latest) {
        this.error(`No backup found for '${target}'.`);
        return 1;
      }
      this.info(`Would restore ${target} from ${latest.backup}.`);
      return 0;
    }

    let restored;
    try {
      restored = restoreLatestBackup(root, target, user);
    } catch (err) {
      this.error(`Could not restore ${target}: ${(err as Error).message}`);
      return 1;
    }
    if (!restored) {
      this.error(`No backup found for '${target}'.`, "Run `ambykit restore` to list available backups.");
      return 1;
    }
    if (!restored.verified) {
      this.error(`Restored ${target} from ${restored.backup}, but its contents do not match the backup.`);
      return 1;
    }
    this.success(`Restored ${target} from ${restored.backup}.`);
    return 0;
  }
}
