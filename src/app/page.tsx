import { connection } from "next/server";
import { getUnits } from "@/lib/db";
import { Explorer } from "@/components/Explorer";
import { Homes } from "@/components/Homes";
import { Building } from "@/components/Building";
import { PriceList } from "@/components/PriceList";
import { Enquire } from "@/components/Enquire";
import { DayToEvening, Opening, StepInside } from "@/components/Story";
import { Footer } from "@/components/Footer";

export default async function Page() {
  await connection();
  const units = getUnits();
  return (
    <>
      <main>
        <Explorer units={units} />
        <Opening />
        <StepInside />
        <Homes units={units} />
        <Building units={units} />
        <DayToEvening />
        <PriceList units={units} />
        <Enquire units={units} />
      </main>
      <Footer />
    </>
  );
}
