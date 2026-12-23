import { requirePagePermission } from "@/backend/auth/context";
import { initDatabase } from "@/backend/db/database";
import { RiderService } from "@/backend/services";
import PageHeader from "@/components/shared/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { RiderFormButton } from "@/features/riders/components/RiderFormButton";
import { Bike, Edit, Plus } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function RidersPage() {
  await initDatabase();
  await requirePagePermission("MANAGE_RIDERS");

  const riders = await RiderService.getAll();

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="space-y-1">
          <PageHeader>
            <Bike />
            Riders
          </PageHeader>
          <p className="text-sm text-muted-foreground">
            The people who deliver orders. Pick one when an order goes out or
            is delivered.
          </p>
        </div>
        <RiderFormButton>
          <Plus size={16} />
          Add Rider
        </RiderFormButton>
      </div>

      <Card>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Mobile Number</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {riders.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={4}
                    className="py-12 text-center text-muted-foreground"
                  >
                    No riders yet.
                  </TableCell>
                </TableRow>
              ) : (
                riders.map((rider) => (
                  <TableRow key={rider.riderId}>
                    <TableCell className="font-medium">{rider.name}</TableCell>
                    <TableCell>{rider.phone || "—"}</TableCell>
                    <TableCell>
                      <Badge variant={rider.isActive ? "default" : "secondary"}>
                        {rider.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <RiderFormButton
                        rider={rider}
                        variant="outline"
                        size="icon"
                        aria-label={`Edit ${rider.name}`}
                      >
                        <Edit />
                      </RiderFormButton>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
