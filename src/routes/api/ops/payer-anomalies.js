import { createFileRoute } from "@tanstack/react-router";
import { requireUserRoute } from "@/lib/auth-middleware";

// Payer Performance Alerting — compares each payer's denial rate and CARC mix
// against the peer average. Any measure above 1.5x baseline is an anomaly and
// writes a PAYER_ANOMALY_DETECTED row. Arithmetic only: no model, no thresholds
// that move between runs.

const asArray = (result) => (Array.isArray(result) ? result : result?.items ?? []);
const carcOf = (row) => String(row.carc_code ?? row.denial_code ?? "").toUpperCase();
const BASELINE_MULTIPLIER = 1.5;
// A 1.5x ratio on two denials out of six is noise. A CARC anomaly has to rest on
// a real sample and a real share before it is worth a specialist's morning.
const MIN_CARC_SAMPLE = 3;
const MIN_CARC_SHARE = 25;
const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

export const Route = createFileRoute("/api/ops/payer-anomalies")({
  server: {
    middleware: [requireUserRoute],
    handlers: {
      POST: async ({ context }) => {
        if (context.user?.role !== "admin") {
          return Response.json({ error: "Admin only." }, { status: 403 });
        }
        const base44 = context.getBase44().asServiceRole;
        const [payers, claims, denials] = await Promise.all([
          base44.entities.Payer.list().then(asArray),
          base44.entities.Claim.list().then(asArray),
          base44.entities.Denial.list().then(asArray),
        ]);

        const profiles = payers.map((payer) => {
          const payerClaims = claims.filter((c) => c.payer_name === payer.name);
          const payerDenials = denials.filter((d) => d.payer_name === payer.name);
          const carcCounts = {};
          for (const denial of payerDenials) {
            const carc = carcOf(denial);
            if (carc) carcCounts[carc] = (carcCounts[carc] || 0) + 1;
          }
          return {
            payer,
            claims: payerClaims.length,
            denials: payerDenials.length,
            at_risk: round2(
              payerDenials.reduce((sum, d) => sum + (Number(d.at_risk_amount ?? d.denied_amount) || 0), 0),
            ),
            denial_rate: payerClaims.length ? round2((payerDenials.length / payerClaims.length) * 100) : 0,
            carc_counts: carcCounts,
            carc_shares: Object.fromEntries(
              Object.entries(carcCounts).map(([carc, count]) => [
                carc,
                payerDenials.length ? round2((count / payerDenials.length) * 100) : 0,
              ]),
            ),
          };
        });

        const rated = profiles.filter((p) => p.claims > 0);
        const peer_denial_rate = rated.length
          ? round2(rated.reduce((sum, p) => sum + p.denial_rate, 0) / rated.length)
          : 0;

        const totalDenials = denials.length || 1;
        const peerCarcShare = {};
        for (const denial of denials) {
          const carc = carcOf(denial);
          if (carc) peerCarcShare[carc] = (peerCarcShare[carc] || 0) + 1;
        }
        for (const key of Object.keys(peerCarcShare)) {
          peerCarcShare[key] = round2((peerCarcShare[key] / totalDenials) * 100);
        }

        // Append-only audit: a rerun never deletes or rewrites an earlier
        // PAYER_ANOMALY_DETECTED row. Every scan is tagged with its own batch id
        // so the history can be lined up against the weekly schedule.
        const now = new Date().toISOString();
        const run_id = `ppa-${now}`;
        const results = [];

        for (const profile of profiles) {
          const anomalies = [];

          if (peer_denial_rate > 0 && profile.denial_rate > BASELINE_MULTIPLIER * peer_denial_rate) {
            anomalies.push({
              measure: "denial_rate",
              observed: profile.denial_rate,
              baseline: peer_denial_rate,
              multiplier: round2(profile.denial_rate / peer_denial_rate),
            });
          }

          for (const [carc, share] of Object.entries(profile.carc_shares)) {
            const baseline = peerCarcShare[carc] ?? 0;
            const count = profile.carc_counts[carc] ?? 0;
            if (count < MIN_CARC_SAMPLE || share < MIN_CARC_SHARE) continue;
            if (baseline > 0 && share > BASELINE_MULTIPLIER * baseline) {
              anomalies.push({
                measure: `carc_frequency:${carc}`,
                observed: share,
                baseline,
                multiplier: round2(share / baseline),
                count,
              });
            }
          }

          if (anomalies.length) {
            await base44.entities.ActivityLog.create({
              entity_type: "payer",
              entity_id: profile.payer.id,
              action: "PAYER_ANOMALY_DETECTED",
              payload: {
                run_id,
                payer_name: profile.payer.name,
                denial_rate: profile.denial_rate,
                peer_denial_rate,
                multiplier: BASELINE_MULTIPLIER,
                claims: profile.claims,
                denials: profile.denials,
                at_risk: profile.at_risk,
                carc_shares: profile.carc_shares,
                peer_carc_shares: peerCarcShare,
                anomalies,
              },
              performed_at: now,
              occurred_at: now,
              actor: "system",
              actor_name: "Payer Performance Alerting",
              detail: `${profile.payer.name} · ${anomalies
                .map((a) => `${a.measure} ${a.observed.toFixed(2)} vs ${a.baseline.toFixed(2)} baseline (${a.multiplier.toFixed(2)}x)`)
                .join(" · ")}`,
            });
          }

          results.push({
            payer_name: profile.payer.name,
            claims: profile.claims,
            denials: profile.denials,
            denial_rate: profile.denial_rate,
            peer_denial_rate,
            carc_shares: profile.carc_shares,
            anomalies,
          });
        }

        const anomalyCount = results.reduce((sum, r) => sum + r.anomalies.length, 0);

        return Response.json({
          run_id,
          baseline_multiplier: BASELINE_MULTIPLIER,
          peer_denial_rate,
          payers_evaluated: results.length,
          payers_flagged: results.filter((r) => r.anomalies.length > 0).length,
          anomalies: anomalyCount,
          results,
        });
      },
    },
  },
});