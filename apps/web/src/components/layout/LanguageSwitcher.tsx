'use client';

import * as React from 'react';
import { Languages } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/DropdownMenu';

export function LanguageSwitcher() {
  const [currentLocale, setCurrentLocale] = React.useState('en');

  React.useEffect(() => {
    // Read from NEXT_LOCALE cookie or document lang
    const match = document.cookie.match(/NEXT_LOCALE=([^;]+)/);
    if (match?.[1]) {
      setCurrentLocale(match[1]);
    }
  }, []);

  const switchLocale = (locale: string) => {
    document.cookie = `NEXT_LOCALE=${locale};path=/;max-age=31536000;SameSite=Lax`;
    setCurrentLocale(locale);
    // Reload to apply language translations
    window.location.reload();
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-1.5 h-9 px-2 text-xs font-semibold" aria-label="Select language">
          <Languages className="h-4 w-4" />
          <span>{currentLocale === 'hi' ? 'हिंदी' : 'English'}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => switchLocale('en')} className="font-medium">
          English
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => switchLocale('hi')} className="font-medium font-devanagari">
          हिंदी (Hindi)
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
