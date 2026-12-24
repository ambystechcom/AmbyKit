import { expect, it, vi } from "vitest";
import { DashboardCommand } from "../../../src/cli/dashboard.js";
import { runFullscreen } from "../../../src/cli/ui/interactive/fullscreen.js";
import { initFleetState, reduceFleet } from "../../../src/cli/ui/interactive/fleet.js";
import { performFleetIntent } from "../../../src/cli/ui/interactive/fleet-actions.js";
import { fleetView } from "../../helpers/fleet-fixture.js";
import { runCommand } from "../../helpers/run-command.js";
import { ready } from "./fixtures.js";

vi.mock("../../../src/cli/ui/interactive/fullscreen.js", () => ({ runFullscreen: vi.fn() }));
vi.mock("../../../src/cli/ui/callout.js", async (original) => ({
  ...(await original<typeof import("../../../src/cli/ui/callout.js")>()), outdatedWarning: async () => "",
}));

class TtyDashboard extends DashboardCommand {
  constructor() { super(); this.caps = { ...this.caps, isTTY: true }; }
}

it("A04 refuses the interactive dashboard before dry-run controls are installed", async () => {
  const r = await runCommand(new TtyDashboard(), ready(), [], { "dry-run": true, interactive: true });
  expect(runFullscreen).not.toHaveBeenCalled();
  expect(r.err).toContain("--dry-run");
  expect(r.code).toBe(1);
});

it("A21 cancels pending stops on a changed run even with an identical lane", () => {
  const root = ready();
  const old = fleetView([{}]);
  const next = fleetView([{}], { run: "001-alpha.2" });
  for (const sequence of ["X", "x"]) {
    const pending = reduceFleet(old, initFleetState(), { sequence });
    expect(pending.confirm).toBeTruthy();
    const after = reduceFleet(next, pending, { sequence: "y" });
    const writeDirective = vi.fn(() => ({ ok: true as const, lane: "lane-1-1" }));
    if (after.intent) performFleetIntent(root, next, after.intent, { writeDirective, approveGate: vi.fn() });
    expect(writeDirective).not.toHaveBeenCalled();
    expect(after.confirm).toBeNull();
  }
});
