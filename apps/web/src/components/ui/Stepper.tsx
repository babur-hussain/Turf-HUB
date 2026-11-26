import * as React from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface Step {
  id: string;
  title: string;
  description?: string;
}

interface StepperProps {
  steps: Step[];
  currentStepIndex: number;
  className?: string;
  onStepClick?: (stepIndex: number) => void;
}

export function Stepper({
  steps,
  currentStepIndex,
  className,
  onStepClick,
}: StepperProps) {
  return (
    <nav aria-label="Progress" className={cn('w-full', className)}>
      <ol className="flex items-center w-full">
        {steps.map((step, index) => {
          const isCompleted = index < currentStepIndex;
          const isCurrent = index === currentStepIndex;
          const isClickable = Boolean(onStepClick && index <= currentStepIndex);

          return (
            <li
              key={step.id}
              className={cn(
                'relative flex-1 flex flex-col items-center sm:items-start text-center sm:text-left',
                index !== steps.length - 1 && 'pr-4 sm:pr-8'
              )}
            >
              <div className="flex items-center w-full">
                <button
                  type="button"
                  disabled={!isClickable}
                  onClick={() => isClickable && onStepClick?.(index)}
                  className={cn(
                    'relative z-10 flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2',
                    isCompleted && 'bg-primary text-primary-foreground',
                    isCurrent && 'border-2 border-primary bg-background text-primary font-bold',
                    !isCompleted && !isCurrent && 'border-2 border-muted bg-background text-muted-foreground',
                    !isClickable && 'cursor-default'
                  )}
                  aria-current={isCurrent ? 'step' : undefined}
                >
                  {isCompleted ? <Check className="h-4 w-4" /> : index + 1}
                </button>
                {index !== steps.length - 1 && (
                  <div
                    className={cn(
                      'hidden sm:block h-0.5 flex-1 ml-2 mr-2',
                      isCompleted ? 'bg-primary' : 'bg-muted'
                    )}
                    aria-hidden="true"
                  />
                )}
              </div>
              <div className="mt-2">
                <span
                  className={cn(
                    'text-xs font-medium block',
                    isCurrent ? 'text-primary' : isCompleted ? 'text-foreground' : 'text-muted-foreground'
                  )}
                >
                  {step.title}
                </span>
                {step.description && (
                  <span className="text-[11px] text-muted-foreground hidden md:block">
                    {step.description}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
