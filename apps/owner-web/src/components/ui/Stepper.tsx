import React from 'react';
import { cn } from '@/lib/utils';
import { Check } from 'lucide-react';

export interface StepItem {
  id: string;
  title: string;
  description?: string;
}

interface StepperProps {
  steps: StepItem[];
  currentStepIndex: number;
  onStepClick?: (index: number) => void;
  className?: string;
}

export function Stepper({ steps, currentStepIndex, onStepClick, className }: StepperProps) {
  return (
    <div className={cn('w-full', className)}>
      <div className="flex items-center justify-between relative">
        {/* Background track line */}
        <div className="absolute top-5 left-6 right-6 h-0.5 bg-muted -z-0" />

        {steps.map((step, index) => {
          const isCompleted = index < currentStepIndex;
          const isCurrent = index === currentStepIndex;
          const isPending = index > currentStepIndex;

          return (
            <button
              key={step.id}
              type="button"
              disabled={!onStepClick || isPending}
              onClick={() => onStepClick?.(index)}
              className={cn(
                'flex flex-col items-center group relative z-10 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-xl p-1 transition-all',
                !onStepClick || isPending ? 'cursor-default' : 'cursor-pointer hover:opacity-90',
              )}
            >
              <div
                className={cn(
                  'w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold transition-all shadow-xs',
                  isCompleted && 'bg-primary text-primary-foreground',
                  isCurrent && 'bg-primary text-primary-foreground ring-4 ring-primary/20 scale-105',
                  isPending && 'bg-muted border border-border text-muted-foreground',
                )}
              >
                {isCompleted ? <Check className="w-5 h-5 stroke-[2.5]" /> : index + 1}
              </div>
              <span
                className={cn(
                  'mt-2 text-xs font-bold text-center max-w-[90px] sm:max-w-[120px] line-clamp-1',
                  isCurrent ? 'text-primary' : isCompleted ? 'text-foreground' : 'text-muted-foreground',
                )}
              >
                {step.title}
              </span>
              {step.description && (
                <span className="text-[10px] text-muted-foreground hidden md:block text-center max-w-[110px] line-clamp-1">
                  {step.description}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
