import { motion } from 'framer-motion';
import { Check, X } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Felfedéskor a válaszgomb megtartja a saját színét (így a diák a színe alapján is
 * azonnal megtalálja), a helyes válasz pedig egy zöld pipát kap.
 */
export const CorrectMark = ({ className, size = 'md' }: { className?: string; size?: 'md' | 'lg' }) => (
  <motion.span
    initial={{ scale: 0, rotate: -45 }}
    animate={{ scale: 1, rotate: 0 }}
    transition={{ type: 'spring', stiffness: 450, damping: 14 }}
    className={cn(
      'flex shrink-0 items-center justify-center rounded-full bg-quiz-green text-white ring-[3px] ring-white shadow-lg shadow-quiz-green/40',
      size === 'lg' ? 'h-11 w-11' : 'h-9 w-9',
      className
    )}
  >
    <Check className={size === 'lg' ? 'h-7 w-7' : 'h-6 w-6'} strokeWidth={4} />
  </motion.span>
);

export const WrongMark = ({ className, size = 'md' }: { className?: string; size?: 'md' | 'lg' }) => (
  <motion.span
    initial={{ scale: 0 }}
    animate={{ scale: 1 }}
    transition={{ type: 'spring', stiffness: 450, damping: 16 }}
    className={cn(
      'flex shrink-0 items-center justify-center rounded-full bg-destructive text-white ring-[3px] ring-white shadow-lg',
      size === 'lg' ? 'h-11 w-11' : 'h-9 w-9',
      className
    )}
  >
    <X className={size === 'lg' ? 'h-7 w-7' : 'h-6 w-6'} strokeWidth={4} />
  </motion.span>
);
