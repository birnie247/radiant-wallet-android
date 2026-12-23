import { useState } from "react";
import type { LineState } from "../lib/lineState";

/** The line of light. Its words stand beside it, see lineWords. */
export default function BeamLine({ state, pulse = 0 }: {
  state: LineState;
  /** Counts the payments that landed. The line pulses once when it changes, not for those before it was drawn. */
  pulse?: number;
}) {
  const [before] = useState(pulse);
  // The key makes it a new element each time, so that its animation starts again.
  return <div key={pulse} className={`beam ${state.kind}${pulse === before ? "" : " pulse"}`} aria-hidden="true" />;
}
