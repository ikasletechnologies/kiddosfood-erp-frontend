import BranchScope from "@/components/branch/BranchScope";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <BranchScope kind="purchases">{children}</BranchScope>;
}
