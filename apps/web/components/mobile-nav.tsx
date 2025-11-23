"use client";

import * as React from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";

import { Button } from "@/components/ui/button";

export function MobileNav() {
  const [isOpen, setIsOpen] = React.useState(false);

  // Prevent body scroll when menu is open
  React.useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "unset";
    }
    return () => {
      document.body.style.overflow = "unset";
    };
  }, [isOpen]);

  return (
    <div className="flex sm:hidden">
      <Button
        variant="ghost"
        size="icon"
        onClick={() => setIsOpen(!isOpen)}
        aria-label="Toggle Menu"
      >
        {isOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </Button>

      {isOpen && (
        <div className="fixed inset-0 top-16 z-50 grid h-[calc(100vh-4rem)] grid-flow-row auto-rows-max overflow-auto bg-background p-6 pb-32 shadow-xl animate-in slide-in-from-bottom-10 md:hidden">
           <div className="relative z-20 grid gap-6 rounded-md p-4">
              <nav className="grid grid-flow-row auto-rows-max text-sm font-medium gap-4">
                  <Link
                    href="/"
                    className="flex w-full items-center rounded-md p-2 hover:bg-accent/10 hover:text-accent transition-colors"
                    onClick={() => setIsOpen(false)}
                  >
                    Home
                  </Link>
                  <Link
                    href="/story-spark"
                    className="flex w-full items-center rounded-md p-2 hover:bg-accent/10 hover:text-accent transition-colors"
                    onClick={() => setIsOpen(false)}
                  >
                    Story spark generator
                  </Link>
                  <Link
                    href="/history"
                    className="flex w-full items-center rounded-md p-2 hover:bg-accent/10 hover:text-accent transition-colors"
                    onClick={() => setIsOpen(false)}
                  >
                    History
                  </Link>
              </nav>
           </div>
        </div>
      )}
    </div>
  );
}

