import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { asArray } from "@/lib/sdk";

// Loads a denial with everything the detail view needs to tell its story.
export function useDenialDetail(denialId) {
  const [state, setState] = useState({ loading: true, denial: null, claim: null, appeals: [], logs: [] });

  const load = async () => {
    const denial = await base44.entities.Denial.get(denialId);
    const [claim, appeals, logs] = await Promise.all([
      denial.claim_id ? base44.entities.Claim.get(denial.claim_id).catch(() => null) : null,
      base44.entities.Appeal.filter({ denial_id: denialId }, { sort: "-created_date", limit: 20 }).then(asArray),
      base44.entities.ActivityLog.filter({ denial_id: denialId }, { sort: "-performed_at", limit: 50 }).then(
        asArray,
      ),
    ]);
    setState({ loading: false, denial, claim, appeals, logs });
  };

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        await load();
      } catch (error) {
        if (alive) setState((s) => ({ ...s, loading: false, error }));
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [denialId]);

  return { ...state, reload: load };
}