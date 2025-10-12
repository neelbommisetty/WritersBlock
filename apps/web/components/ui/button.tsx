import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';

import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 ring-offset-background no-underline',
  {
    variants: {
      variant: {
        default:
          'border border-transparent bg-primary text-primary-foreground shadow hover:bg-primary/90 hover:text-primary-foreground data-[state=open]:bg-primary/90',
        destructive:
          'border border-transparent bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90 data-[state=open]:bg-destructive/90',
        outline:
          'border border-input bg-background text-foreground shadow-sm hover:bg-accent/20 hover:text-foreground data-[state=open]:bg-accent/20',
        secondary:
          'border border-transparent bg-secondary text-secondary-foreground shadow-sm hover:bg-secondary/80 data-[state=open]:bg-secondary/80',
        ghost:
          'border border-transparent text-foreground hover:bg-accent/20 hover:text-accent-foreground data-[state=open]:bg-accent/20 data-[state=open]:text-accent-foreground',
        link: 'text-primary underline-offset-4 hover:underline focus-visible:ring-0 focus-visible:ring-offset-0',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-9 rounded-md px-3',
        lg: 'h-11 rounded-md px-8',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  readonly asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  },
);
Button.displayName = 'Button';

export { Button, buttonVariants };
