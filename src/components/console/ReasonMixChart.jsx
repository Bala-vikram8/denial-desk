import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { compactMoney } from "@/lib/format";

const axis = { fontSize: 10, fill: "hsl(215 13% 43%)" };

export default function ReasonMixChart({ reasons = [], onSelect }) {
  const data = reasons.slice(0, 8);
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="font-mono text-[9.5px] uppercase tracking-[0.13em] text-muted-foreground">
        Denied dollars by AI category
      </div>
      <div className="mt-0.5 text-[13px] font-semibold text-foreground">Where the money leaks</div>
      <div className="mt-0.5 font-mono text-[8.5px] uppercase tracking-[0.1em] text-muted-foreground/80">
        click a bar to open those denials
      </div>
      <div className="mt-3 h-[220px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: 8, bottom: 0, left: 0 }}>
            <XAxis type="number" hide />
            <YAxis
              type="category"
              dataKey="reason"
              tick={{ ...axis, fontSize: 9.5 }}
              tickLine={false}
              axisLine={false}
              width={104}
            />
            <Tooltip
              cursor={{ fill: "hsl(210 20% 96%)" }}
              contentStyle={{
                borderRadius: 8,
                border: "1px solid hsl(214 18% 87%)",
                fontSize: 11,
              }}
              formatter={(value) => [compactMoney(value), "denied"]}
            />
            <Bar
              dataKey="denied"
              radius={[0, 3, 3, 0]}
              barSize={11}
              cursor={onSelect ? "pointer" : "default"}
              onClick={(entry) => onSelect?.(entry?.payload?.reason ?? entry?.reason)}
            >
              {data.map((entry, i) => (
                <Cell
                  key={entry.reason}
                  fill={i === 0 ? "hsl(0 66% 53%)" : i < 3 ? "hsl(35 88% 52%)" : "hsl(214 40% 55%)"}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}