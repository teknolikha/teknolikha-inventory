import { and, eq, ne } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb } from "../../../db";
import { jobOrders } from "../../../db/schema";
import { AppAccessError, ensureMember } from "../../../lib/invoice-data";
import { philippineHolidays } from "../../../lib/ph-holidays";

// Job order pickup dates and Philippine holidays for the Calendar. Invoice pickups and due dates come from the app's main data,
// which the page already has.

const ORGANIZATION_ID = "teknolikha";

export async function GET() {
  try {
    const user = (await auth())?.user;
    if (!user?.id || !user.email) throw new AppAccessError("Please sign in to open the calendar.");
    await ensureMember({ userId: user.id, email: user.email, displayName: user.name || user.email });
    const [orders, holidays] = await Promise.all([getDb().select({ id: jobOrders.id, number: jobOrders.number, customerId: jobOrders.customerId, subject: jobOrders.subject,
      pickupDate: jobOrders.pickupDate, status: jobOrders.status })
      .from(jobOrders).where(and(eq(jobOrders.organizationId, ORGANIZATION_ID), ne(jobOrders.pickupDate, ""))), philippineHolidays()]);
    return Response.json({ jobOrders: orders, holidays });
  } catch (error) {
    if (error instanceof AppAccessError) return Response.json({ error: error.message }, { status: 403 });
    console.error(error);
    return Response.json({ error: "The calendar is unavailable. Please try again." }, { status: 500 });
  }
}
