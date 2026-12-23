import type { LineState } from "../lib/lineState";

/** The line of light. Its words stand beside it, see lineWords. */
export default function BeamLine({ state }: {
  state: LineState;
  /** Counts the payments that landed while the wallet was open. Not drawn yet. */
  pulse?: number;
}) {
  return <div className={`beam ${state.kind}`} aria-hidden="true" />;
}
