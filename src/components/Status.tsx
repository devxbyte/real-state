import type { UnitStatus } from "@/data/tower";
export const STATUS_LABEL: Record<UnitStatus, string> = { available: "Available", held: "On hold", sold: "Sold" };
const TONE: Record<UnitStatus, string> = { available: "bg-[#1f8a5b]", held: "bg-[#d99a2b]", sold: "bg-[#93a8a0]" };
export function Status({ status }: { status: UnitStatus }) {
  return <span className="inline-flex items-center gap-2 whitespace-nowrap"><i className={`size-2.5 rounded-full ${TONE[status]}`} />{STATUS_LABEL[status]}</span>;
}
