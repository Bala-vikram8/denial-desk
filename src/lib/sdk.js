export const asArray = (result) => (Array.isArray(result) ? result : result?.items ?? []);

export const todayIso = () => new Date().toISOString().slice(0, 10);

export const daysBetween = (from, to = new Date()) => {
  const start = new Date(from);
  if (Number.isNaN(start.getTime())) return 0;
  return Math.max(0, Math.round((to.getTime() - start.getTime()) / 86400000));
};