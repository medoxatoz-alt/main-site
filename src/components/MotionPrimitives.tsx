'use client';

import React from 'react';
import { MotionConfig, motion, AnimatePresence } from 'framer-motion';

export const MEDOX_EASE = [0.16, 1, 0.3, 1] as const;

export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

export function MotionFade({
  children,
  className = '',
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay, ease: MEDOX_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function MotionTabPanel({
  tabKey,
  children,
  className = '',
}: {
  tabKey: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={tabKey}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.18, ease: MEDOX_EASE }}
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

export function MotionModalOverlay({
  children,
  onClose,
  className = 'fixed inset-0 z-[3100] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm sm:p-4',
}: {
  children: React.ReactNode;
  onClose?: () => void;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      onClick={(e) => {
        if (onClose && e.target === e.currentTarget) onClose();
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
