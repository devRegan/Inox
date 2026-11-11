import { Suspense } from "react";
import type { ReactNode } from "react";
import ChatApp from "@/components/ChatApp";

export default function WorkspaceLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <Suspense fallback={null}>
      <ChatApp />
      {children}
    </Suspense>
  );
}
