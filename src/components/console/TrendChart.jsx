import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { compactMoney, money } from "@/lib/format";

const axis = { fontSize: 10, fill: "hsl(215 13% 43%)" };

export default function TrendChart({ months = [] }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="flex items-baseline justify-between">
        <div>
          <div className="font-mono text-[9.5px] uppercase tracking-[0.13em] text-muted-foreground">
            Denied vs recovered
          </div>
          <div className="mt-0.5 text-[13px] font-semibold text-foreground">Monthly trend</div>
        </div>
        <div className="flex items-center gap-3 font-mono text-[9px] uppercase tracking-[0.08em]">
          <span className="flex items-center gap-1 text-muted-foreground">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: "hsl(214 50% 40%)" }} /> denied
          </span>
          <span className="flex items-center gap-1 text-muted-foreground">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: "hsl(184 62% 34%)" }} /> recovered
          </span>
        </div>
      </div>
      <div className="mt-3 h-[220px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={months} margin={{ top: 4, right: 4, bottom: 0, left: -18 }}>
            <defs>
              <linearGradient id="deniedFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="hsl(214 50% 40%)" stopOpacity={0.18} />
                <stop offset="100%" stopColor="hsl(214 50% 40%)" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="recoveredFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="hsl(184 62% 34%)" stopOpacity={0.26} />
                <stop offset="100%" stopColor="hsl(184 62% 34%)" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="2 4" stroke="hsl(214 18% 90%)" vertical={false} />
            <XAxis dataKey="month" tick={axis} tickLine={false} axisLine={false} />
            <YAxis
              tick={axis}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v) => compactMoney(v)}
              width={58}
            />
            <Tooltip
              contentStyle={{
                borderRadius: 8,
                border: "1px solid hsl(214 18% 87%)",
                fontSize: 11,
                boxShadow: "0 8px 24px -12px rgba(16,32,48,0.3)",
              }}
              formatter={(value, name) => [money(value), name]}
            />
            <Area
              type="monotone"
              dataKey="denied"
              stroke="hsl(214 50% 40%)"
              strokeWidth={1.6}
              fill="url(#deniedFill)"
            />
            <Area
              type="monotone"
              dataKey="recovered"
              stroke="hsl(184 62% 34%)"
              strokeWidth={1.8}
              fill="url(#recoveredFill)"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}