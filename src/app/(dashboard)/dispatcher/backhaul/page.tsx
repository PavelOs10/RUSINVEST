import { redirect } from "next/navigation";

export default function DispatcherBackhaulPage() {
  redirect("/dispatcher/orders?orderDirection=export_backhaul");
}
