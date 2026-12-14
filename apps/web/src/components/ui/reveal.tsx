"use client";

import { motion } from "motion/react";

export function Reveal({
  children,
  delay = 0,
  className,
}: Readonly<{ children: React.ReactNode; delay?: number; className?: string }>) {
  return (
    <motion.div
      className={
        className ? `motion-reduce:transform-none! ${className}` : "motion-reduce:transform-none!"
      }
      initial={{ y: 18 }}
      animate={{ y: 0 }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}
