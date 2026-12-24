import { redirect } from "next/navigation";

/** Old address: every warehouse is on one screen now. */
export default function Page() {
  redirect("/warehouse");
}
