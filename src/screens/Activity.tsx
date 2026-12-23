import ActivityList from "../components/ActivityList";
import type { Nav } from "../types";

/** Every transaction the wallet has loaded: the newest 25 (see loadHistory). */
export default function Activity({ nav }: { nav: Nav }) {
  return (
    <div className="app">
      <div className="topbar">
        <h1>Activity</h1>
      </div>
      <div className="content">
        <ActivityList
          entries={nav.history}
          totalKnown={nav.historyTotal}
          mode="all"
          hideAmounts={nav.hideBalance}
        />
      </div>
    </div>
  );
}
