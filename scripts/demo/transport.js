export async function send(input) {
  const r = await fetch("/demo", {
    method: "POST",
    body: JSON.stringify(input),
    headers: { "Content-Type": "application/json" },
  });
  if (!r.ok) throw Error("Action blocked. Refresh the queue and check the record.");
  return r.json();
}
const action =
  (name) =>
  ({ data }) =>
    send({ action: name, data });
export const draftAppeal = action("draftAppeal");
export const updateAppeal = action("updateAppeal");
export const submitCorrectedClaim = action("submitCorrectedClaim");
export const confirmDenialDate = action("confirmDenialDate");
export const useServerFn = (fn) => fn;
