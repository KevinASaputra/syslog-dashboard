"use client";

import { AnimatePresence, MotionConfig, motion, type Variants } from "motion/react";
import Link from "next/link";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";

const guides = [
  { id: "snmpv3-setup", label: "SNMPv3", version: "v3" },
  { id: "snmpv2-setup", label: "SNMPv2c", version: "v2c" },
] as const;

const guideControlClass =
  "cursor-pointer rounded-full px-4 py-2 text-sm font-medium text-[#52594e] transition-colors hover:bg-[#edf1e8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#536b46] aria-pressed:bg-[#20251e] aria-pressed:text-white aria-[current=page]:bg-[#20251e] aria-[current=page]:text-white motion-reduce:transition-none";

const slideVariants: Variants = {
  enter: (direction: number) => ({ x: direction * 24, opacity: 0 }),
  visible: { x: 0, opacity: 1, transition: { duration: 0.26, ease: "easeOut" } },
  exit: (direction: number) => ({
    x: -direction * 24,
    opacity: 0,
    transition: { duration: 0.18, ease: "easeIn" },
  }),
};

export function SnmpSetupSlideshow({
  v3,
  v2c,
  initialVersion = "SNMPv3",
  embedded = false,
}: {
  v3: ReactNode;
  v2c: ReactNode;
  initialVersion?: (typeof guides)[number]["label"];
  embedded?: boolean;
}) {
  const routeGuide = initialVersion === "SNMPv2c" ? guides[1] : guides[0];
  const [selected, setSelected] = useState<(typeof guides)[number]>(routeGuide);
  const active = embedded ? routeGuide : selected;
  const sectionRef = useRef<HTMLElement>(null);
  const panelId = useId();
  const showingV2c = active.id === "snmpv2-setup";
  const direction = showingV2c ? 1 : -1;

  useEffect(() => {
    if (embedded) return;

    function openLinkedGuide() {
      const guide = guides.find(({ id }) => `#${id}` === window.location.hash);
      if (guide) {
        setSelected(guide);
        sectionRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
      }
    }

    openLinkedGuide();
    window.addEventListener("hashchange", openLinkedGuide);
    return () => window.removeEventListener("hashchange", openLinkedGuide);
  }, [embedded]);

  return (
    <section
      ref={sectionRef}
      aria-label="SNMP setup"
      aria-roledescription="carousel"
      className={
        embedded
          ? "overflow-x-clip"
          : "overflow-x-clip border-t border-[#deded3] bg-[#f4f3ec] pt-12 sm:pt-16 lg:pt-20"
      }
    >
      <div className={embedded ? "mb-8" : "mx-auto mb-8 max-w-7xl px-6 sm:px-10"}>
        <fieldset className="inline-flex gap-1 rounded-full border border-[#dcddd3] bg-[#faf9f3] p-1">
          <legend className="sr-only">SNMP version</legend>
          {guides.map((guide) =>
            embedded ? (
              <Link
                key={guide.id}
                href={`/dashboard?snmp=${guide.version}`}
                aria-current={active.id === guide.id ? "page" : undefined}
                className={guideControlClass}
              >
                {guide.label}
              </Link>
            ) : (
              <button
                key={guide.id}
                type="button"
                aria-pressed={active.id === guide.id}
                aria-controls={panelId}
                onClick={() => {
                  setSelected(guide);
                  window.history.replaceState(window.history.state, "", `#${guide.id}`);
                }}
                className={guideControlClass}
              >
                {guide.label}
              </button>
            ),
          )}
        </fieldset>
      </div>
      <div id={panelId}>
        <MotionConfig reducedMotion="user">
          <AnimatePresence initial={false} mode="wait" custom={direction}>
            <motion.div
              key={active.id}
              role="group"
              aria-roledescription="slide"
              aria-label={active.label}
              variants={slideVariants}
              custom={direction}
              initial="enter"
              animate="visible"
              exit="exit"
            >
              {showingV2c ? v2c : v3}
            </motion.div>
          </AnimatePresence>
        </MotionConfig>
      </div>
    </section>
  );
}
