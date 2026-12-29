import { Droplets, Landmark, Wifi, Zap } from 'lucide-react';
import type { ServiceCategory } from '../types';

interface CategoryIconProps {
  category: ServiceCategory;
  className?: string;
  strokeWidth?: number;
}

export function CategoryIcon({
  category,
  className = 'w-4 h-4',
  strokeWidth = 2,
}: CategoryIconProps) {
  switch (category) {
    case 'electricity':
      return <Zap className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'water':
      return <Droplets className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'internet':
      return <Wifi className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'public_services':
      return <Landmark className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
  }
}
